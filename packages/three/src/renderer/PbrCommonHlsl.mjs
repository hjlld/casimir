/**
 * Shared HLSL PBR BRDF and lighting evaluation helpers reused across
 * BuiltinPipelineShaders and deferred/virtual-geometry resolve passes
 * to guarantee 1:1 visual parity under identical scene lights and IBL.
 */

export const PBR_COMMON_BRDF_HLSL = `
float3 casimirEvaluatePbrSurface(
		float3 worldPosition,
		float3 cameraPosition,
		float3 base,
		float roughness,
		float metalness,
		float3 emission,
		float3 n,
		float3 ambientColor,
		uint envMapIndex,
		uint envIsCube,
		float envIntensity,
		uint lightsIndex,
		uint lightCount ) {
		float3 view = normalize(cameraPosition - worldPosition);
		float3 result = emission + ambientColor * base * (1.0f - metalness * 0.75f);
		float normalVisibility = max(dot(n, view), 0.0001f);
		float3 f0 = lerp(float3(0.04f, 0.04f, 0.04f), base, metalness);
		float3 iblFresnel = f0 + (max(float3(1.0f - roughness, 1.0f - roughness, 1.0f - roughness),
		f0) - f0) * pow(1.0f - normalVisibility, 5.0f);
		float3 reflection = reflect(-view, n);
		if (envMapIndex == 0xffffu) {
		float skyT = saturate(reflection.y * 0.5f + 0.5f);
		float3 environment = lerp(float3(0.06f, 0.07f, 0.09f),
		float3(0.38f, 0.44f, 0.54f), skyT) +
		max(ambientColor, float3(0.08f, 0.09f, 0.11f)) * 0.6f;
		result += environment * iblFresnel * (1.0f - 0.55f * roughness);
		} else {
		float3 envSpecular = casimirSampleEnvDirection(envMapIndex, envIsCube, envIntensity, reflection, clamp(roughness * 4.0f, 0.0f, 4.0f));
		float3 envDiffuse = casimirSampleEnvDirection(envMapIndex, envIsCube, envIntensity, n, 5.0f);
		result += (1.0f - iblFresnel) * (1.0f - metalness) * base * envDiffuse +
		iblFresnel * envSpecular * (1.0f - 0.5f * roughness);
		}
		uint count = min(lightCount, 128u);
		if (count == 0u || lightsIndex == 0u) return result;
		StructuredBuffer<LightData> lights = ResourceDescriptorHeap[lightsIndex];
		[loop] for (uint i = 0u; i < count; ++i) {
		LightData light = lights[i];
		float3 toLight = light.positionRange.xyz - worldPosition;
		float distance = length(toLight);
		float3 l = light.directionIntensity.xyz;
		float attenuation = light.directionIntensity.w;
		if (light.colorType.w > 0.5f) {
		l = toLight / max(distance, 0.0001f);
		float distanceSquared = max(dot(toLight, toLight), 0.01f);
		float inverseSquare = 1.0f / distanceSquared;
		float range = max(light.positionRange.w, 0.0f);
		if (range > 0.0f) {
		float rangeRatio = distance / range;
		float rangeWindow = saturate(1.0f - rangeRatio * rangeRatio * rangeRatio * rangeRatio);
		inverseSquare *= rangeWindow * rangeWindow;
		}
		attenuation *= inverseSquare;
		if (light.colorType.w > 1.5f) {
			float cone = dot(-l, normalize(light.spot.xyz));
			attenuation *= smoothstep(light.spot.z, light.spot.y, cone);
		}
		}
		float ndl = saturate(dot(n, l));
		float3 h = normalize(l + view);
		float ndh = saturate(dot(n, h));
		float ndv = normalVisibility;
		float a = max(roughness * roughness, 0.0025f), a2 = a * a;
		float d = ndh * ndh * (a2 - 1.0f) + 1.0f;
		float distribution = a2 / (3.14159265f * d * d);
		float k = (roughness + 1.0f) * (roughness + 1.0f) * 0.125f;
		float geometry = (ndl / (ndl * (1.0f - k) + k)) * (ndv / (ndv * (1.0f - k) + k));
		float3 fresnel = f0 + (1.0f - f0) * pow(1.0f - saturate(dot(h, view)), 5.0f);
		float3 diffuse = base * (1.0f - metalness) / 3.14159265f;
		float3 radiance = light.colorType.rgb * attenuation * ndl;
		result += (diffuse + distribution * geometry * fresnel / max(4.0f * ndv, 0.0001f)) * radiance;
		}
		return result;
}
`;

export const PBR_COMMON_ENV_HLSL = `
float3 casimirSampleEnvDirection(uint index, uint isCube, float intensity, float3 direction, float level) {
		if (isCube != 0u) {
		TextureCube<float4> envCube = ResourceDescriptorHeap[index];
		return envCube.SampleLevel(CasimirLinearWrapSampler, direction, level).rgb * intensity;
		}
		float2 eqUv = float2(atan2(direction.z, direction.x) * 0.15915494f + 0.5f,
		acos(clamp(direction.y, -1.0f, 1.0f)) * 0.31830989f);
		Texture2D<float4> envTex = ResourceDescriptorHeap[index];
		return envTex.SampleLevel(CasimirLinearWrapSampler, eqUv, level).rgb * intensity;
}
`;
