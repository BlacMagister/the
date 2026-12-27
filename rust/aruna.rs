//! Shared elevation, coastline, sun visibility and low-power software renderer.
//! Compile with npm run wasm. No JS bindings, allocator or external crates required.
use std::cell::RefCell;

// Matches src/region.js. The same atlas feeds both renderers.
const SIDE: usize = 1536;
const CELL: f32 = 3.;
const X0: f32 = SIDE as f32 / 2.;
const Z0: f32 = X0 + 510. / CELL;
const SCALE: f32 = 1. / CELL;
const AREA: usize = SIDE * SIDE;
const TILE: usize = 256;
const PIXELS: usize = 640 * 640;

struct Atlas {
    tile: [f32; 64 * 64],
    height: [u8; AREA],
    shore: [u8; AREA * 4],
    ripples: [u8; TILE * TILE * 4],
    output: [u32; PIXELS],
}
thread_local! {
    static DATA: RefCell<Atlas> = const { RefCell::new(Atlas {
        tile: [0.0;4096], height:[0;AREA], shore:[0;AREA*4],
        ripples:[0;TILE*TILE*4], output:[0;PIXELS],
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
            3 => a.output.as_mut_ptr() as usize,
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
            let h = a.height[idx] as i32;
            let slope_x = a.height[idx - 1] as i32 - a.height[idx + 1] as i32;
            let slope_z = a.height[idx - SIDE] as i32 - a.height[idx + SIDE] as i32;
            let len = ((slope_x * slope_x + slope_z * slope_z + 36) as f32).sqrt();
            let sun = (0.48 * slope_x as f32 - 0.72 * slope_z as f32 + 3.0) / len;
            m[k + 1] = (sun * 109. + 110.) as u8;
            // Store a vegetation mask under the hills for the software renderer.
            if h > 0 {
                m[k + 3] = (1820. / len) as u8
            }
        }
        water_texture(&mut a.ripples);
    });
}

#[inline]
fn rgb(r: f32, g: f32, b: f32) -> u32 {
    0xff000000 | (r as u8 as u32) | ((g as u8 as u32) << 8) | ((b as u8 as u32) << 16)
}
#[inline]
fn map_index(x: f32, z: f32) -> usize {
    ((z * SCALE + Z0) as usize).min(SIDE - 1) * SIDE + ((x * SCALE + X0) as usize).min(SIDE - 1)
}

// Project a coastal heightfield column by column. Front-to-back traversal skips
// hidden terrain and avoids submitting thousands of paths to Canvas on Android.
#[no_mangle]
pub extern "C" fn draw(
    width: usize,
    height: usize,
    x: f32,
    y: f32,
    z: f32,
    cos: f32,
    sin: f32,
    focal: f32,
    horizon: f32,
    time: f32,
) {
    if width == 0 || height == 0 || width > 1024 || height > PIXELS / width || focal <= 0. {
        return;
    }
    DATA.with(|cell| {
        let Atlas {
            height: terrain,
            shore,
            ripples,
            output,
            ..
        } = &mut *cell.borrow_mut();
        let waterline = (horizon as usize).min(height);
        output[..waterline * width].fill(0);
        let half = width as f32 * 0.5;
        for j in waterline..height {
            let dist = (y * focal / (j as f32 + 1. - horizon).max(0.25)).min(2600.);
            let haze = ((dist - 42.).max(0.) * 0.00082).min(1.);
            let span = dist / focal;
            let mut wx = x - dist * sin - half * cos * span;
            let mut wz = z - dist * cos + half * sin * span;
            for i in 0..width {
                let k = map_index(wx, wz) * 4;
                let coast = 1. - shore[k] as f32 / 255.;
                let a = (((wx * 1.6 + time * 3.) as i32 & 255)
                    + 256 * ((wz * 3.1 - time * 4.) as i32 & 255)) as usize
                    * 4;
                let b = (((wx * 4. - time * 6.) as i32 & 255)
                    + 256 * ((wz * 5. + time * 3.) as i32 & 255)) as usize
                    * 4;
                let wave = (ripples[a + 1] as f32 + ripples[b] as f32 - 256.) * 0.003;
                let shallow = coast * coast;
                let surf = (coast + wave * 0.14 - 0.91).max(0.) * 920.;
                let dx = (i as f32 - half) / focal;
                let light = (1. - (cos * dx - sin - 0.49 + wave * 0.24).abs() * 4.).max(0.)
                    * (cos + sin * dx).max(0.);
                let sparkle =
                    light * light * ((wave + 0.05) * 2.).max(0.) * 200. * (1. - y / dist).max(0.);
                let shade = 1. - shore[k + 2] as f32 * 0.00165;
                let white = surf + sparkle + wave * 24.;
                output[j * width + i] = rgb(
                    mix((7. + shallow * 50. + white) * shade, 143., haze),
                    mix((84. + coast * 143. + white) * shade, 199., haze),
                    mix((129. + coast * 79. + white * 0.72) * shade, 215., haze),
                );
                wx += cos * span;
                wz -= sin * span;
            }
        }
        for i in 0..width {
            let ray = (i as f32 - half) / focal;
            let dx = cos * ray - sin;
            let dz = -cos - sin * ray;
            let sun = (1. - (dx - 0.49).abs()).max(0.) * (-dz).clamp(0., 1.);
            let mut ceiling = height;
            let mut shoreline = 0usize;
            let mut dist = 2.;
            while dist < 1480. && ceiling > 0 {
                let wx = x + dx * dist;
                let wz = z + dz * dist;
                if (wz + 510.).abs() > 2600. || wx.abs() > 2600. {
                    break;
                }
                let ix = map_index(wx, wz);
                let k = ix * 4;
                let h = terrain[ix] as f32;
                if ix >= AREA - SIDE || ix % SIDE == SIDE - 1 || wz < -Z0 * CELL || wx < -X0 * CELL
                {
                    dist += 10.;
                    continue;
                }
                if h > 0. {
                    let tx = (wx * SCALE + X0).fract();
                    let tz = (wz * SCALE + Z0).fract();
                    let height_at = mix(
                        mix(h, terrain[ix + 1] as f32, tx),
                        mix(terrain[ix + SIDE] as f32, terrain[ix + SIDE + 1] as f32, tx),
                        tz,
                    );
                    let density = shore[k + 3] as f32 / 255.;
                    let seed = hash(ix as u32);
                    let tree = h > 5. && density > 0.33 && (seed & 255) < 178;
                    let top = height_at
                        + if tree {
                            (seed >> 24) as f32 * 0.0085
                        } else {
                            0.
                        };
                    let f = focal / dist;
                    let low = ceiling.min((horizon + y * f + 1.) as usize);
                    let high = (horizon + (y - top) * f) as usize;
                    if high < low {
                        let fog = ((dist - 65.).max(0.)
                            * (0.00087 + 0.00029 * (1. - height_at / 92.).max(0.)))
                        .min(0.96);
                        let diffuse = shore[k + 1] as f32 / 255.;
                        let lum = (0.48 + diffuse * 0.73) * (1. - shore[k + 2] as f32 * 0.0013);
                        let (r, g, b) = if h < 3. {
                            (222., 201., 152.)
                        } else if h > 183. {
                            (93., 75., 69.)
                        } else if tree {
                            (38. + density * 47., 86. + density * 64., 50.)
                        } else if density > 0.68 {
                            (60., 111., 52.)
                        } else {
                            (122., 126., 119.)
                        };
                        let red = mix(r * lum, 121. + sun * 107., fog);
                        let green = mix(g * lum, 185. + sun * 26., fog);
                        let blue = mix(b * lum + 17., 214. - sun * 37., fog);
                        // Sample fine relief in world space along the visible cliff face.
                        let u = ((wx * 2.8 + wz * 3.3) as i32 & 255) as usize;
                        let slope = (dist / focal) * 3.;
                        for row in high..low {
                            let v = (((row as f32 - horizon) * slope - y * 3. + wx * 0.7) as i32
                                & 255) as usize;
                            let sample = (v * 256 + u) * 4;
                            let detail = (ripples[sample + 2] as f32 - 128.) * 0.17
                                + (ripples[sample + 1] as f32 - 128.) * 0.16;
                            let relief = detail * 1.38 * (1. - fog);
                            output[row * width + i] =
                                rgb(red + relief, green + relief, blue + relief * 0.82);
                        }
                        if shoreline == 0 {
                            shoreline = low
                        }
                        ceiling = high;
                    }
                }
                // Skip open water in conservative steps using the baked shore distance.
                dist += (1.04 + dist * 0.008).max(shore[k] as f32 * 0.155);
            }
            // A single mirrored sample per water pixel prevents dark accumulation
            // under tall shorelines when many depth slices overlap.
            if shoreline > ceiling && shoreline < height {
                let end = height.min(shoreline + shoreline - ceiling);
                for row in shoreline..end {
                    let offset = (row - shoreline) as i32;
                    let uv = ((i + row * 1793 + (time * 13.) as usize * 256) & 65535) * 4;
                    let jitter = (ripples[uv] as i32 - 128) * offset / 470;
                    let source = (shoreline as i32 - offset - 1 + jitter)
                        .clamp(ceiling as i32, shoreline as i32 - 1);
                    let sample = output[source as usize * width + i];
                    let old = output[row * width + i];
                    // Fade reflected cliffs toward the viewer and break up
                    // the far edge of each reflection with the wave normal.
                    let falloff = offset as f32 / (shoreline - ceiling) as f32;
                    let strength = (1. - falloff * falloff)
                        * (0.46 + (ripples[uv + 1] as f32 - 128.) * 0.001)
                        / (1. + offset as f32 * 5. / focal);
                    let weight = (strength * 256.) as u32;
                    let blend = |mask: u32| -> u32 {
                        (((sample & mask) * weight + (old & mask) * (256 - weight)) >> 8) & mask
                    };
                    output[row * width + i] = blend(0xff00ff) | blend(0xff00) | 0xff000000u32;
                }
            }
        }
    });
}
