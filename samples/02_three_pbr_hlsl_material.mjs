import {
  Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry,
} from '@casimir-gpu/three';
import { OrbitControls } from '@casimir-gpu/three/addons/controls/OrbitControls.mjs';
import { HLSLMaterial } from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

const state = await startSample({
  async prepare({ scene, camera, renderer, device, state }) {
    const pbr = new Mesh(new PlaneGeometry(2.2, 1.2), new MeshStandardMaterial({
      color: 0xd97b35, roughness: 0.32, metalness: 0.25,
    }));
    pbr.position.set(-0.8, 0, -0.2);
    scene.add(pbr);
    const finishes = [
      [0.18, 0.0, 0x7fd7ff], [0.32, 0.35, 0xe7a05a], [0.48, 0.7, 0xb8c4d4],
      [0.7, 0.9, 0xe8eef5], [0.9, 0.1, 0x6ac488],
    ];
    finishes.forEach(([roughness, metalness, color], index) => {
      const sphere = new Mesh(new SphereGeometry(0.28, 28, 18), new MeshStandardMaterial({
        color, roughness, metalness,
      }));
      sphere.position.set(-1.5 + index * 0.75, 0.84, -0.45 + (index % 2) * 0.35);
      sphere.name = `PBRRoughness${index + 1}`;
      scene.add(sphere);
    });
    const material = new HLSLMaterial({
      name: 'Sample02HLSL',
      vertexSource: `struct VSIn { float3 position : POSITION; float3 normal : NORMAL; float2 uv : TEXCOORD0; };
        struct VSOut { float4 position : SV_POSITION; };
        VSOut VSMain(VSIn input) { VSOut output; output.position = float4(input.position, 1); return output; }`,
      fragmentSource: `cbuffer Material : register(b0) { float4 tint; };
        struct PSIn { float4 position : SV_POSITION; };
        float4 PSMain(PSIn input) : SV_TARGET { return float4(tint.rgb * tint.a, 1); }`,
      uniforms: { tint: [0.2, 0.75, 0.35, 1] },
    });
    const custom = new Mesh(new PlaneGeometry(1.1, 1.1), material);
    custom.position.set(1, 0, 0.2);
    scene.add(custom);
    const controls = new OrbitControls(camera, document.getElementById('c'));
    controls.target?.set?.(0, 0, 0);
    state.controls = controls;
    state.hlslMaterial = material;
    await material.compile(device, renderer.cache);
  },
});
state.update = ({ state: sample }) => sample.controls?.update?.(1 / 60);
