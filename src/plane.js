import * as THREE from 'three'
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"

const circle = 2 * Math.PI
const red = '#e62316', cream = '#fff3d2', ink = '#162b3b', gold = '#ffb329'

function decal(width, height, draw) {
  const canvas = document.createElement('canvas')
  const scale=width>=1024 ? .5 : 1
  canvas.width = width*scale
  canvas.height = height*scale
  const ctx=canvas.getContext('2d')
  ctx.scale(scale,scale)
  draw(ctx, width, height)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function paint(ctx, w, h) {
  ctx.fillStyle = red
  ctx.fillRect(0, 0, w, h)
  // Avoid hundreds of thousands of tiny draw calls during mobile startup.
  const sheen = ctx.createLinearGradient(0,0,0,h)
  sheen.addColorStop(0,'#ffb26e15')
  sheen.addColorStop(.45,'#b2241100')
  sheen.addColorStop(1,'#65001830')
  ctx.fillStyle=sheen
  ctx.fillRect(0,0,w,h)
}

function seam(ctx, x, y, length, horizontal = false) {
  ctx.save()
  ctx.translate(x, y)
  if (horizontal) ctx.rotate(-Math.PI / 2)
  ctx.fillStyle = '#450b123e'
  ctx.fillRect(0, 0, 2, length)
  ctx.fillStyle = '#ffd1a345'
  ctx.fillRect(2, 0, 2, length)
  for (let i = 0; i < length; i += 15) {
    ctx.fillStyle = '#440e1a69'
    ctx.fillRect(7, i, 3, 3)
    ctx.fillStyle = '#ffdbb693'
    ctx.fillRect(7, i + 2, 3, 2)
  }
  ctx.restore()
}

function insignia(ctx, x, y, size) {
  ctx.save()
  ctx.translate(x, y)
  for (const [k, color] of [[1, cream], [.91, ink]]) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(0, 0, size * k, 0, circle)
    ctx.fill()
  }
  ctx.fillStyle = cream
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, r = size * (i % 2 ? .35 : .86)
    ctx.lineTo(Math.sin(a) * r, -Math.cos(a) * r)
  }
  ctx.fill()
  ctx.restore()
}

function bodyPaint(c, w, h) {
  paint(c, w, h)
  for (let i = 0; i < 2; i++) {
    c.save()
    if (i) { c.translate(0, h); c.scale(1, -1) }
    c.fillStyle = cream
    c.beginPath()
    c.moveTo(0, 200)
    c.lineTo(1220, 224)
    c.lineTo(1070, 193)
    c.lineTo(2048, 225)
    c.lineTo(955, 256)
    c.lineTo(1100, 290)
    c.lineTo(0, 278)
    c.fill()
    c.fillStyle = gold
    c.fillRect(0, 300, 870, 8)
    for (const x of [178, 216, 492, 870, 1290, 1610, 1810]) seam(c, x, 0, h / 2)
    seam(c, 0, 359, w, true)
    seam(c, 0, 90, w, true)
    c.restore()
  }
  c.fillStyle = ink
  c.fillRect(192, 0, 15, h)
  c.fillStyle = cream
  c.fillRect(150, 0, 38, h)
  c.fillRect(1560, 0, 60, h)
  c.fillRect(1640, 0, 26, h)
}

function wingPaint(c, w, h) {
  paint(c, w, h)
  c.fillStyle = cream
  c.fillRect(745, 0, 90, h)
  c.fillRect(852, 0, 24, h)
  c.fillStyle = ink
  c.fillRect(887, 0, 12, h)
  c.fillStyle = gold
  c.fillRect(902, 0, 8, h)
  for (let x = 155; x < w; x += 116) seam(c, x, 0, h)
  seam(c, 0, 116, w, true)
  seam(c, 0, 394, w, true)
  seam(c, 362, 423, 550, true)
  insignia(c, 577, 249, 111)
}

function surface(points, uvs, rows, cols, flip = false) {
  const faces = []
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j, b = a + cols
      if (flip) faces.push(a, a + 1, b, b, a + 1, b + 1)
      else faces.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  return geo
}

// Cross sections run from the nose towards the tail. The canopy only uses the upper half.
function hull(profile, arc = circle) {
  const points = [], uv = [], n = 48
  const min = profile[0][0], len = profile[profile.length - 1][0] - min
  for (const [z, rx, ry = rx, y = 0] of profile) {
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const a = t * arc - (arc === circle ? 0 : arc / 2)
      points.push(rx * Math.sin(a), y + ry * Math.cos(a), z)
      uv.push((z - min) / len, 1 - t)
    }
  }
  return surface(points, uv, profile.length, n + 1)
}

function airfoil(side) {
  const points = [], uv = [], n = 28
  const profile = [
    [0, 2.26, -.47], [.76, 2.22, -.47], [1.12, 2.07, -.42], [3.7, 1.53, -.23],
    [4.56, 1.29, -.13], [4.78, 1.16, -.10], [4.95, .87, -.08],
    [5.06, .54, -.09], [5.12, .12, -.1], [5.13, .004, -.1],
  ]
  for (const [x, width, center] of profile) {
    for (let i = 0; i <= n; i++) {
      const a = circle * i / n, u = -Math.cos(a)
      const t = (1 - u) * .5
      const y = .066 * width * Math.sin(a) * (1 - .48 * u) + .065 * t
      points.push(side * x, y + x * .065, center + u * width * .5)
      uv.push(x / 5.13, t)
    }
  }
  return surface(points, uv, profile.length, n + 1, side > 0)
}

export function makePlane(envMap) {
  const plane = new THREE.Group()
  function material(color, metalness = .14, roughness = .32, extra = {}) {
    const {envMapIntensity=1,...opts}=extra
    return new THREE.MeshPhongMaterial({
      color, shininess:Math.max(10,160*(1.-roughness*1.7)), envMap,
      specular:new THREE.Color().setScalar(.12+metalness*.64),
      combine:THREE.MixOperation,reflectivity:envMapIntensity*(.018+metalness*.35), ...opts,
    })
  }
  const enamel = material(red, .22, .25)
  const stripe = material(cream)
  const brass = material(gold, .48, .27)
  const chrome = material('#abbcc6', .84, .23)
  const metal = material('#253340', .60, .32)
  const dark = material('#131e25', .3, .55)
  const glass = material('#246483', .46, .14, { transparent: true, opacity: .84, envMapIntensity: 1.65, depthWrite: false })
  const lacquer = map => material(0xffffff, .17, .3, { map })
  const wingMat = lacquer(decal(1024, 512, wingPaint))
  const ball = new THREE.SphereGeometry(1, 12, 8)
  const box = new THREE.BoxGeometry()
  function add(geometry, mat, x = 0, y = 0, z = 0, parent = plane) {
    const part = new THREE.Mesh(geometry, mat)
    part.position.set(x, y, z)
    part.castShadow = !mat.transparent
    part.receiveShadow = true
    parent.add(part)
    return part
  }
  function ellipsoid(mat, x, y, z, a, b, c, parent) {
    const mesh = add(ball, mat, x, y, z, parent)
    mesh.scale.set(a, b, c)
    return mesh
  }
  function cable(vertices, size, mat) {
    const curve = new THREE.CatmullRomCurve3(vertices.map(p => new THREE.Vector3(...p)))
    return add(new THREE.TubeGeometry(curve, Math.max(3, vertices.length + 1), size, 6, false), mat)
  }
  function band(z, r, size, mat) {
    return add(new THREE.TorusGeometry(r, size, 5, 36), mat, 0, 0, z)
  }

  add(hull([
    [-2.54, .55], [-2.52, .64], [-2.45, .714], [-2.35, .755], [-2.04, .79],
    [-1.74, .8], [-1.66, .76], [-1.56, .77], [-1, .765, .8, .01],
    [-.59, .735, .795, .024], [0, .672, .747, .035], [.72, .574, .637, .071],
    [1.52, .447, .477, .102], [2.5, .284, .30, .153], [3.32, .154, .18, .189],
    [3.59, .074, .10, .21], [3.67, 0, 0, .23],
  ]), lacquer(decal(2048, 1024, bodyPaint)))
  band(-1.705, .785, .028, metal)
  band(-1.765, .795, .018, chrome)
  band(-2.49, .68, .019, brass)
  ellipsoid(dark, 0, 0, -2.51, .59, .04, .59).rotation.x = Math.PI / 2
  for (let i = 0; i < 16; i++) {
    const a = circle * i / 16
    const rib = add(box, metal, Math.sin(a) * .441, Math.cos(a) * .441, -2.55)
    rib.rotation.z = -a
    rib.scale.set(.08, .24, .045)
  }
  const propeller = new THREE.Group()
  plane.add(propeller)
  propeller.position.z = -2.67
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Group()
    blade.rotation.z = circle * i / 3
    propeller.add(blade)
    const blur = new THREE.MeshBasicMaterial({ color: 0x1d2129, transparent: true, opacity: .36, depthWrite: false })
    ellipsoid(blur, 0, 1, 0, .122, .84, .048, blade).rotation.y = .4
    ellipsoid(new THREE.MeshBasicMaterial({ color: gold, transparent: true, opacity: .68, depthWrite: false }),
      0, 1.73, 0, .073, .116, .039, blade)
  }
  const fan = decal(256, 256, c => {
    const g = c.createRadialGradient(128,128,16,128,128,128)
    for (const [p, col] of [[0,'#16171730'],[.7,'#10172120'],[.95,'#1927350f'],[.96,'#ffc16028'],[1,'#ffeab300']]) g.addColorStop(p, col)
    c.fillStyle = g
    c.fillRect(0,0,256,256)
  })
  add(new THREE.PlaneGeometry(3.7, 3.7), new THREE.MeshBasicMaterial({
    map: fan, transparent: true, side: THREE.DoubleSide, depthWrite: false,
  }), 0, 0, -2.67)
  add(hull([[-3.36,0],[-3.34,.085],[-3.25,.178],[-3.09,.273],[-2.88,.336],[-2.71,.36],[-2.59,.36]]), enamel)
  band(-2.74, .359, .017, stripe)
  band(-2.61, .36, .015, chrome)
  ellipsoid(chrome, 0, 0, -3.357, .046, .046, .03)

  const pane = [
    [-.94,.026,.02,.80],[-.76,.31,.325,.739],[-.49,.463,.537,.70],
    [-.17,.50,.658,.65],[.18,.496,.692,.608],[.56,.46,.643,.563],
    [.93,.392,.477,.537],[1.21,.291,.30,.522],[1.57,.026,.024,.534],
  ]
  ellipsoid(dark, 0, .633, .21, .525, .235, 1.04).rotation.x = .136
  ellipsoid(metal, 0, .876, .585, .35, .302, .18)
  ellipsoid(dark, 0, .865, .23, .306, .34, .28)
  ellipsoid(stripe, 0, 1.042, .131, .231, .24, .243)
  ellipsoid(metal, 0, 1.056, .005, .224, .128, .15)
  add(hull(pane, Math.PI), glass)
  for (const idx of [1, 3, 5, 7]) {
    const [z, rx, ry, y] = pane[idx]
    const arc = []
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI * (i / 16 - .5)
      arc.push([rx * Math.sin(a), y + ry * Math.cos(a), z])
    }
    cable(arc, idx === 5 ? .045 : .025, idx === 5 ? enamel : metal)
  }
  cable(pane.map(([z,, ry, y]) => [0, y + ry, z]), .017, metal)

  for (const side of [-1,1]) {
    cable(pane.map(([z, rx,, y]) => [side * rx, y, z]), .047, enamel)
    add(airfoil(side), wingMat, 0, -.358, 0)
    ellipsoid(enamel, .66 * side, -.297, -.38, .35, .221, 1.229)
    ellipsoid(material(0xffffff, 0, .3, { emissive: side === 1 ? 0x00ff92 : 0xff1000 }),
      side * 5.07, .012, -.29, .055, .058, .12)
    add(airfoil(side), wingMat, 0, .18, 2.92).scale.set(.37, .57, .55)
    // Cowling vents and exhaust pipes
    for (let i = 0; i < 5; i++) {
      const x = side * (.759 - .008 * i), z = -1.52 + i * .135
      const vent = ellipsoid(dark, x, .124, z, .031, .129, .046)
      vent.rotation.x = -.27
      ellipsoid(chrome, x, .13, z - .043, .025, .121, .014).rotation.x = -.27
      cable([[x * .85,-.15,z],[x * 1.054,-.156,z + .037],[x * 1.095,-.15,z + .14]], .054, metal)
    }
  }
  // Symmetric swept vertical stabilizer.
  const fin = new THREE.Shape()
  fin.moveTo(1.8, .31)
  fin.bezierCurveTo(2.61,.50,2.55,1.78,3.42,1.78)
  fin.bezierCurveTo(3.89,1.78,3.67,.82,3.64,.42)
  fin.quadraticCurveTo(3.59,.14,3.42,.15)
  fin.lineTo(1.8,.31)
  const rudder = new THREE.ExtrudeGeometry(fin, { depth:.074, bevelSize:.043, bevelThickness:.035, bevelSegments:3 })
  const uv = rudder.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    const u = (uv.getX(i) - 3.215) / 2.15 + .5
    uv.setXY(i, rudder.attributes.normal.getZ(i) < 0 ? 1 - u : u, uv.getY(i) / 1.91)
  }
  const tail = decal(512,512,(c,w,h) => {
    paint(c,w,h)
    c.fillStyle = cream
    c.fillRect(0,72,w,21)
    c.fillRect(0,103,w,7)
    c.fillRect(0,368,w,32)
    c.save()
    c.font = 'italic 900 148px sans-serif'
    c.textAlign = 'center'
    c.fillText('07', 256, 291, 149)
    c.restore()
    seam(c,342,0,h)
  })
  // The port side needs its own lettering orientation.
  const tailMat = lacquer(tail)
  const finMesh = add(rudder, tailMat, .037)
  finMesh.rotation.y = -Math.PI / 2
  cable([[0,.512,1.67],[0,1.014,1.75]], .016, metal)
  cable([[0,1.014,1.75],[0,1.776,3.3]], .004, dark)
  batchParts(plane)
  return { plane, propeller }
}

function batchParts(plane) {
  const groups = new Map()
  for (const part of plane.children) {
    if (!part.isMesh || part.material.transparent) continue
    const list = groups.get(part.material) || []
    groups.set(part.material, list)
    list.push(part)
  }
  for (const [material, parts] of groups) {
    if (parts.length < 2) continue
    const geos = parts.map(part => {
      part.updateMatrix()
      const geo = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()
      return geo.applyMatrix4(part.matrix)
    })
    const combined = new THREE.Mesh(mergeGeometries(geos), material)
    combined.castShadow = combined.receiveShadow = true
    plane.remove(...parts)
    plane.add(combined)
  }
}
