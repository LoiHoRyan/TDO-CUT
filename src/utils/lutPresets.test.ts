import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FILM_LUT_PRESETS,
  applyCubeLutToRgba,
  buildNamedCubeLut,
  parseCube3dLut,
  sampleCubeLutTrilinear,
  type FilmLutPresetId,
} from './lutPresets.ts';

function buildIdentityCube(size: number, domainMin = [0, 0, 0], domainMax = [1, 1, 1]): string {
  const lines = [
    `# Identity test cube`,
    `TITLE "Identity ${size}"`,
    `LUT_3D_SIZE ${size}`,
    `DOMAIN_MIN ${domainMin.join(' ')}`,
    `DOMAIN_MAX ${domainMax.join(' ')}`,
  ];
  for (let b = 0; b < size; b++) {
    const bv = domainMin[2] + (b / (size - 1)) * (domainMax[2] - domainMin[2]);
    for (let g = 0; g < size; g++) {
      const gv = domainMin[1] + (g / (size - 1)) * (domainMax[1] - domainMin[1]);
      for (let r = 0; r < size; r++) {
        const rv = domainMin[0] + (r / (size - 1)) * (domainMax[0] - domainMin[0]);
        lines.push(`${rv.toFixed(6)} ${gv.toFixed(6)} ${bv.toFixed(6)}`);
      }
    }
  }
  return lines.join('\n');
}

test('FILM_LUT_PRESETS includes all 5 required film looks and generates valid .cube files', () => {
  const required: FilmLutPresetId[] = [
    'teal_orange',
    'kodak_2383',
    'fuji_velvia',
    'noir_silver',
    'warm_vlog',
  ];

  for (const id of required) {
    assert.ok(FILM_LUT_PRESETS[id], `Missing preset ${id}`);
    const cubeText = buildNamedCubeLut(id, 9);
    assert.ok(cubeText.includes('LUT_3D_SIZE 9'));
    assert.ok(cubeText.includes('DOMAIN_MIN 0.0 0.0 0.0'));
    assert.ok(cubeText.includes('DOMAIN_MAX 1.0 1.0 1.0'));

    const parsed = parseCube3dLut(cubeText);
    assert.equal(parsed.size, 9);
    assert.equal(parsed.data.length, 9 * 9 * 9 * 3);
    assert.ok(parsed.title.includes(FILM_LUT_PRESETS[id].name));
  }
});

test('parseCube3dLut validates malformed inputs and respects comments & domain bounds', () => {
  assert.throws(() => parseCube3dLut(''), /empty/i);
  assert.throws(() => parseCube3dLut('TITLE "Missing size"\n0 0 0'), /LUT_3D_SIZE/i);
  assert.throws(() => parseCube3dLut('LUT_1D_SIZE 4\n0 0 0\n1 1 1\n'), /1D/i);
  assert.throws(
    () => parseCube3dLut('LUT_3D_SIZE 2\n0 0 0\n1 1 1\n'),
    /Expected 8 RGB entries/i
  );
  assert.throws(
    () => parseCube3dLut('LUT_3D_SIZE 2\nDOMAIN_MIN 1 0 0\nDOMAIN_MAX 0 1 1\n' + '0 0 0\n'.repeat(8)),
    /Invalid \.cube domain/i
  );

  const customDomainCube = buildIdentityCube(4, [0.1, 0.2, 0.0], [0.9, 0.8, 1.0]);
  const parsed = parseCube3dLut(customDomainCube);
  assert.deepEqual(parsed.domainMin, [0.1, 0.2, 0.0]);
  assert.deepEqual(parsed.domainMax, [0.9, 0.8, 1.0]);
  const [r, g, b] = sampleCubeLutTrilinear(parsed, 0.5, 0.5, 0.5);
  assert.ok(Math.abs(r - 0.5) < 1e-5 && Math.abs(g - 0.5) < 1e-5 && Math.abs(b - 0.5) < 1e-5);
});

test('sampleCubeLutTrilinear performs exact 8-corner trilinear interpolation and intensity mixing', () => {
  const identity = parseCube3dLut(buildIdentityCube(5));
  const testPts: Array<[number, number, number]> = [
    [0, 0, 0],
    [1, 1, 1],
    [0.13, 0.67, 0.42],
    [0.88, 0.21, 0.95],
  ];
  for (const [r, g, b] of testPts) {
    const [or, og, ob] = sampleCubeLutTrilinear(identity, r, g, b, 1.0);
    assert.ok(Math.abs(or - r) < 1e-5);
    assert.ok(Math.abs(og - g) < 1e-5);
    assert.ok(Math.abs(ob - b) < 1e-5);
  }

  // Known non-trivial 2x2x2 cube: output = [r*0.5, g*0.8 + 0.1, 1 - b]
  const customLines = [
    'LUT_3D_SIZE 2',
    '0.0 0.1 1.0', // (0,0,0)
    '0.5 0.1 1.0', // (1,0,0)
    '0.0 0.9 1.0', // (0,1,0)
    '0.5 0.9 1.0', // (1,1,0)
    '0.0 0.1 0.0', // (0,0,1)
    '0.5 0.1 0.0', // (1,0,1)
    '0.0 0.9 0.0', // (0,1,1)
    '0.5 0.9 0.0', // (1,1,1)
  ].join('\n');
  const customLut = parseCube3dLut(customLines);

  const [sr, sg, sb] = sampleCubeLutTrilinear(customLut, 0.25, 0.5, 0.75, 1.0);
  assert.ok(Math.abs(sr - 0.125) < 1e-6);
  assert.ok(Math.abs(sg - 0.5) < 1e-6);
  assert.ok(Math.abs(sb - 0.25) < 1e-6);

  // Intensity = 0 preserves input; intensity = 0.5 blends 50/50
  const [r0, g0, b0] = sampleCubeLutTrilinear(customLut, 0.25, 0.5, 0.75, 0);
  assert.deepEqual([r0, g0, b0], [0.25, 0.5, 0.75]);

  const [rHalf, gHalf, bHalf] = sampleCubeLutTrilinear(customLut, 0.25, 0.5, 0.75, 0.5);
  assert.ok(Math.abs(rHalf - 0.1875) < 1e-6);
  assert.ok(Math.abs(gHalf - 0.5) < 1e-6);
  assert.ok(Math.abs(bHalf - 0.5) < 1e-6);
});

test('named film LUTs impart distinct color science signatures', () => {
  const tealOrange = parseCube3dLut(buildNamedCubeLut('teal_orange', 17));
  const noir = parseCube3dLut(buildNamedCubeLut('noir_silver', 17));
  const velvia = parseCube3dLut(buildNamedCubeLut('fuji_velvia', 17));
  const warmVlog = parseCube3dLut(buildNamedCubeLut('warm_vlog', 17));
  const kodak = parseCube3dLut(buildNamedCubeLut('kodak_2383', 17));

  // Noir Silver must produce pure neutral monochrome RGB
  const [nr, ng, nb] = sampleCubeLutTrilinear(noir, 0.8, 0.35, 0.15);
  assert.ok(Math.abs(nr - ng) < 1e-4 && Math.abs(ng - nb) < 1e-4);

  // Teal & Orange pushes neutral dark shadows cool (B > R) and neutral highlights warm (R > B)
  const [shR, , shB] = sampleCubeLutTrilinear(tealOrange, 0.15, 0.15, 0.15);
  const [hiR, , hiB] = sampleCubeLutTrilinear(tealOrange, 0.85, 0.85, 0.85);
  assert.ok(shB > shR, `Expected teal shadow B(${shB}) > R(${shR})`);
  assert.ok(hiR > hiB, `Expected orange highlight R(${hiR}) > B(${hiB})`);

  // Fuji Velvia increases chroma/saturation compared to input
  const [vr, vg, vb] = sampleCubeLutTrilinear(velvia, 0.2, 0.65, 0.3);
  const inChroma = 0.65 - 0.2;
  const outChroma = Math.max(vr, vg, vb) - Math.min(vr, vg, vb);
  assert.ok(outChroma > inChroma, `Expected Velvia to boost chroma (${outChroma} > ${inChroma})`);

  // Warm Vlog lifts deep shadows above 0 and warms midtones
  const [wlR, wlG, wlB] = sampleCubeLutTrilinear(warmVlog, 0.0, 0.0, 0.0);
  assert.ok(wlR > 0 && wlG > 0 && wlB > 0);
  const [wmR, , wmB] = sampleCubeLutTrilinear(warmVlog, 0.5, 0.5, 0.5);
  assert.ok(wmR > wmB);

  // Kodak 2383 increases midtone contrast (pushes dark midtone down, bright midtone up)
  const [kdLow] = sampleCubeLutTrilinear(kodak, 0.3, 0.3, 0.3);
  const [kdHigh] = sampleCubeLutTrilinear(kodak, 0.7, 0.7, 0.7);
  assert.ok(kdHigh - kdLow > 0.4, `Expected Kodak contrast span > 0.4, got ${kdHigh - kdLow}`);
});

test('applyCubeLutToRgba transforms pixels and preserves alpha channel', () => {
  const noir = parseCube3dLut(buildNamedCubeLut('noir_silver', 9));
  const rgba = new Uint8ClampedArray([
    220, 80, 40, 173,
    30, 180, 210, 255,
  ]);
  const out = applyCubeLutToRgba(rgba, noir, 1.0);
  assert.equal(out.length, 8);
  assert.equal(out[3], 173);
  assert.equal(out[7], 255);
  assert.ok(Math.abs(out[0] - out[1]) <= 1 && Math.abs(out[1] - out[2]) <= 1);
  assert.ok(Math.abs(out[4] - out[5]) <= 1 && Math.abs(out[5] - out[6]) <= 1);
});
