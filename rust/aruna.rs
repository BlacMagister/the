//! Elevation, coastline, cliff shadows and waves for the 3D world and chart.
//! Compile with npm run wasm. No JS bindings, allocator or external crates required.
use std::cell::RefCell;

// Matches src/region.js.
const SIDE: usize = 1536;
const CELL: f32 = 3.;
const X0: f32 = SIDE as f32 / 2.;
const Z0: f32 = X0 + 510. / CELL;
const SCALE: f32 = 1. / CELL;
const AREA: usize = SIDE * SIDE;
const TILE: usize = 256;

struct Atlas {
    tile: [f32; 64 * 64],
    height: [u8; AREA],
    shore: [u8; AREA * 4],
    ripples: [u8; TILE * TILE * 4],
}
thread_local! {
    static DATA: RefCell<Atlas> = const { RefCell::new(Atlas {
        tile: [0.0;4096], height:[0;AREA], shore:[0;AREA*4],
        ripples:[0;TILE*TILE*4],
    }) };
}

// The caller can write one grid, or read one finished image, between calls.
// The buffers are fixed size and cannot move while the module is alive.
#[no_mangle]
pub extern "C" fn address(channel: usize) -> usize {
    DATA.with(|cell| {
        let mut a = cell.borrow_mut();
        match channel {
            0 => a.tile.as_mut_ptr() as usize,
            1 => a.shore.as_mut_ptr() as usize,
            2 => a.ripples.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn island(x: f32, z: f32, w: f32, d: f32, n: usize) {
    if n == 0 || n >= 64 {
        return;
    }
    DATA.with(|cell| {
        let a = &mut *cell.borrow_mut();
        let x0 = (x - w) * SCALE + X0;
        let z0 = (z - d) * SCALE + Z0;
        let w = w * 2. * SCALE;
        let d = d * 2. * SCALE;
        let cols = n as f32 / w;
        let rows = n as f32 / d;
        for j in (z0.ceil() as usize)..((z0 + d).ceil() as usize).min(SIDE) {
            let v = (j as f32 - z0) * rows;
            let b = (v as usize).min(n - 1);
            let dv = v - b as f32;
            for i in (x0.ceil() as usize)..((x0 + w).ceil() as usize).min(SIDE) {
                let u = (i as f32 - x0) * cols;
                let c = (u as usize).min(n - 1);
                let du = u - c as f32;
                let k = c + b * (n + 1);
                let y = if du + dv < 1.0 {
                    a.tile[k] * (1. - du - dv) + a.tile[k + 1] * du + a.tile[k + n + 1] * dv
                } else {
                    a.tile[k + n + 2] * (du + dv - 1.)
                        + a.tile[k + 1] * (1. - dv)
                        + a.tile[k + n + 1] * (1. - du)
                };
                let ix = i + j * SIDE;
                a.height[ix] = a.height[ix].max((y + 0.98) as u8);
            }
        }
    });
}

fn hash(mut k: u32) -> u32 {
    k ^= k >> 16;
    k = k.wrapping_mul(0x7feb352d);
    k ^= k >> 15;
    k = k.wrapping_mul(0x846ca68b);
    k ^ (k >> 16)
}
fn mix(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}
fn smooth(t: f32) -> f32 {
    t * t * (3. - 2. * t)
}
fn noise(x: f32, y: f32, n: u32) -> f32 {
    let i = x.floor() as i32 as u32;
    let j = y.floor() as i32 as u32;
    let sample = |a: u32, b: u32| {
        (hash((a & (n - 1)) + ((b & (n - 1)) << 8) + n * 65537) >> 16) as f32 / 65536.
    };
    let dx = smooth(x - x.floor());
    let dy = smooth(y - y.floor());
    let next = i.wrapping_add(1);
    let row = j.wrapping_add(1);
    mix(
        mix(sample(i, j), sample(next, j), dx),
        mix(sample(i, row), sample(next, row), dx),
        dy,
    )
}

fn water_texture(out: &mut [u8]) {
    let mut field = [0f32; TILE * TILE];
    for j in 0..TILE {
        for i in 0..TILE {
            let x = i as f32 / 256.;
            let y = j as f32 / 256.;
            let warp = noise(x * 8., y * 8., 8) - 0.5;
            let mut height = 0.;
            for p in [4, 8, 16, 32, 64] {
                let f = p as f32;
                height +=
                    (noise(x * f + warp * 0.44, (2. * y + x) * f + warp * 1.2, p) - 0.5) * 4. / f;
            }
            field[i + j * TILE] = height;
        }
    }
    for j in 0..TILE {
        for i in 0..TILE {
            let k = i + j * TILE;
            let dx = field[((i + 1) & 255) + j * TILE] - field[((i + 255) & 255) + j * TILE];
            let dy = field[i + ((j + 1) & 255) * TILE] - field[i + ((j + 255) & 255) * TILE];
            out[k * 4] = (128. + dx * 1550.) as u8;
            out[k * 4 + 1] = (128. + dy * 1120.) as u8;
            out[k * 4 + 2] = (128. + field[k] * 180.) as u8;
            out[k * 4 + 3] = 255;
        }
    }
}

#[no_mangle]
pub extern "C" fn bake() {
    DATA.with(|cell| {
        let a = &mut *cell.borrow_mut();
        // Distance to land via a two-pass chamfer transform. Three metres per texel.
        let m = &mut a.shore;
        for j in 0..SIDE {
            for i in 0..SIDE {
                let idx = j * SIDE + i;
                let k = idx * 4;
                let height = a.height[idx];
                let mut dist = if height > 0 { 0 } else { 255u8 };
                if j > 0 && i > 0 && i + 1 < SIDE {
                    let row = k - 4 * SIDE;
                    dist = dist
                        .min(m[k - 4].min(m[row]).saturating_add(8))
                        .min(m[row - 4].min(m[row + 4]).saturating_add(11));
                    // The sun is northeast. Track the highest occluder along its rays.
                    let shadow = m[row + 1 + 4 * (j % 2)].saturating_sub(1 + (j % 2) as u8);
                    m[k + 1] = height.max(shadow);
                    m[k + 2] = shadow.saturating_sub(height).saturating_mul(32);
                }
                m[k] = dist;
                m[k + 3] = 255;
            }
        }
        for j in (0..SIDE - 1).rev() {
            for i in (1..SIDE - 1).rev() {
                let k = (j * SIDE + i) * 4;
                let row = k + 4 * SIDE;
                m[k] = m[k]
                    .min(m[k + 4].min(m[row]).saturating_add(8))
                    .min(m[row - 4].min(m[row + 4]).saturating_add(11));
            }
        }
        for idx in SIDE + 1..AREA - SIDE - 1 {
            let k = idx * 4;
            let slope_x = a.height[idx - 1] as i32 - a.height[idx + 1] as i32;
            let slope_z = a.height[idx - SIDE] as i32 - a.height[idx + SIDE] as i32;
            let len = ((slope_x * slope_x + slope_z * slope_z + 36) as f32).sqrt();
            let sun = (0.48 * slope_x as f32 - 0.72 * slope_z as f32 + 3.0) / len;
            m[k + 1] = (sun * 109. + 110.) as u8;
        }
        water_texture(&mut a.ripples);
    });
}
