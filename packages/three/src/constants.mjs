/**
 * Compatibility revision string for this Three-style API.
 * @type {string}
 */
export const REVISION = '188-native';
/**
 * Front face selection.
 * @type {number}
 */
export const FrontSide = 0;
/**
 * Back face selection.
 * @type {number}
 */
export const BackSide = 1;
/**
 * Double face selection.
 * @type {number}
 */
export const DoubleSide = 2;
/**
 * No color blending mode.
 * @type {number}
 */
export const NoBlending = 0;
/**
 * Normal color blending mode.
 * @type {number}
 */
export const NormalBlending = 1;
/**
 * Additive color blending mode.
 * @type {number}
 */
export const AdditiveBlending = 2;
/**
 * Subtract color blending mode.
 * @type {number}
 */
export const SubtractBlending = 3;
/**
 * Multiply color blending mode.
 * @type {number}
 */
export const MultiplyBlending = 4;
/**
 * Add source and destination blend terms.
 * @type {number}
 */
export const AddEquation = 100;
/**
 * Subtract destination from source.
 * @type {number}
 */
export const SubtractEquation = 101;
/**
 * Subtract source from destination.
 * @type {number}
 */
export const ReverseSubtractEquation = 102;
/**
 * Select the minimum source and destination values.
 * @type {number}
 */
export const MinEquation = 103;
/**
 * Select the maximum source and destination values.
 * @type {number}
 */
export const MaxEquation = 104;
/**
 * Blend factor equal to zero.
 * @type {number}
 */
export const ZeroFactor = 200;
/**
 * Blend factor equal to one.
 * @type {number}
 */
export const OneFactor = 201;
/**
 * Use source color as the blend factor.
 * @type {number}
 */
export const SrcColorFactor = 202;
/**
 * Use one minus source color as the blend factor.
 * @type {number}
 */
export const OneMinusSrcColorFactor = 203;
/**
 * Use source alpha as the blend factor.
 * @type {number}
 */
export const SrcAlphaFactor = 204;
/**
 * Use one minus source alpha as the blend factor.
 * @type {number}
 */
export const OneMinusSrcAlphaFactor = 205;
/**
 * Use destination alpha as the blend factor.
 * @type {number}
 */
export const DstAlphaFactor = 206;
/**
 * Use one minus destination alpha as the blend factor.
 * @type {number}
 */
export const OneMinusDstAlphaFactor = 207;
/**
 * Use destination color as the blend factor.
 * @type {number}
 */
export const DstColorFactor = 208;
/**
 * Use one minus destination color as the blend factor.
 * @type {number}
 */
export const OneMinusDstColorFactor = 209;
/**
 * Clamp the source color factor by source alpha.
 * @type {number}
 */
export const SrcAlphaSaturateFactor = 210;
/**
 * None face-culling mode.
 * @type {number}
 */
export const CullFaceNone = 0;
/**
 * Back face-culling mode.
 * @type {number}
 */
export const CullFaceBack = 1;
/**
 * Front face-culling mode.
 * @type {number}
 */
export const CullFaceFront = 2;
/**
 * FrontBack face-culling mode.
 * @type {number}
 */
export const CullFaceFrontBack = 3;
/**
 * Never depth comparison.
 * @type {number}
 */
export const NeverDepth = 0;
/**
 * Always depth comparison.
 * @type {number}
 */
export const AlwaysDepth = 1;
/**
 * Less depth comparison.
 * @type {number}
 */
export const LessDepth = 2;
/**
 * LessEqual depth comparison.
 * @type {number}
 */
export const LessEqualDepth = 3;
/**
 * Equal depth comparison.
 * @type {number}
 */
export const EqualDepth = 4;
/**
 * GreaterEqual depth comparison.
 * @type {number}
 */
export const GreaterEqualDepth = 5;
/**
 * Greater depth comparison.
 * @type {number}
 */
export const GreaterDepth = 6;
/**
 * NotEqual depth comparison.
 * @type {number}
 */
export const NotEqualDepth = 7;
/**
 * Never stencil comparison.
 * @type {number}
 */
export const NeverStencilFunc = 0;
/**
 * Less stencil comparison.
 * @type {number}
 */
export const LessStencilFunc = 1;
/**
 * Equal stencil comparison.
 * @type {number}
 */
export const EqualStencilFunc = 2;
/**
 * LessEqual stencil comparison.
 * @type {number}
 */
export const LessEqualStencilFunc = 3;
/**
 * Greater stencil comparison.
 * @type {number}
 */
export const GreaterStencilFunc = 4;
/**
 * NotEqual stencil comparison.
 * @type {number}
 */
export const NotEqualStencilFunc = 5;
/**
 * GreaterEqual stencil comparison.
 * @type {number}
 */
export const GreaterEqualStencilFunc = 6;
/**
 * Always stencil comparison.
 * @type {number}
 */
export const AlwaysStencilFunc = 7;
/**
 * Keep stencil operation.
 * @type {number}
 */
export const KeepStencilOp = 7680;
/**
 * Zero stencil operation.
 * @type {number}
 */
export const ZeroStencilOp = 7681;
/**
 * Replace stencil operation.
 * @type {number}
 */
export const ReplaceStencilOp = 7682;
/**
 * Increment stencil operation.
 * @type {number}
 */
export const IncrementStencilOp = 7683;
/**
 * Decrement stencil operation.
 * @type {number}
 */
export const DecrementStencilOp = 7684;
/**
 * IncrementWrap stencil operation.
 * @type {number}
 */
export const IncrementWrapStencilOp = 34055;
/**
 * DecrementWrap stencil operation.
 * @type {number}
 */
export const DecrementWrapStencilOp = 34056;
/**
 * Invert stencil operation.
 * @type {number}
 */
export const InvertStencilOp = 5386;
/**
 * NotEqual comparison operation.
 * @type {number}
 */
export const NotEqualCompareOp = 1;
/**
 * Less comparison operation.
 * @type {number}
 */
export const LessCompareOp = 2;
/**
 * Equal comparison operation.
 * @type {number}
 */
export const EqualCompareOp = 3;
/**
 * LessEqual comparison operation.
 * @type {number}
 */
export const LessEqualCompareOp = 4;
/**
 * Greater comparison operation.
 * @type {number}
 */
export const GreaterCompareOp = 5;
/**
 * GreaterEqual comparison operation.
 * @type {number}
 */
export const GreaterEqualCompareOp = 6;
/**
 * Always comparison operation.
 * @type {number}
 */
export const AlwaysCompareOp = 8;
/**
 * Repeat texture coordinates outside the unit range.
 * @type {number}
 */
export const RepeatWrapping = 1000;
/**
 * Clamp texture coordinates at the edge texels.
 * @type {number}
 */
export const ClampToEdgeWrapping = 1001;
/**
 * Repeat texture coordinates with mirrored copies.
 * @type {number}
 */
export const MirroredRepeatWrapping = 1002;
/**
 * Select the nearest texel without filtering.
 * @type {number}
 */
export const NearestFilter = 1003;
/**
 * Select the nearest texel and nearest mip level.
 * @type {number}
 */
export const NearestMipmapNearestFilter = 1004;
/**
 * Select the nearest texel and blend adjacent mip levels.
 * @type {number}
 */
export const NearestMipmapLinearFilter = 1005;
/**
 * Linearly filter adjacent texels.
 * @type {number}
 */
export const LinearFilter = 1006;
/**
 * Linearly filter texels at the nearest mip level.
 * @type {number}
 */
export const LinearMipmapNearestFilter = 1007;
/**
 * Linearly filter texels and blend adjacent mip levels.
 * @type {number}
 */
export const LinearMipmapLinearFilter = 1008;
/**
 * UnsignedByte component type.
 * @type {number}
 */
export const UnsignedByteType = 1009;
/**
 * Byte component type.
 * @type {number}
 */
export const ByteType = 1010;
/**
 * Short component type.
 * @type {number}
 */
export const ShortType = 1011;
/**
 * UnsignedShort component type.
 * @type {number}
 */
export const UnsignedShortType = 1012;
/**
 * Int component type.
 * @type {number}
 */
export const IntType = 1013;
/**
 * UnsignedInt component type.
 * @type {number}
 */
export const UnsignedIntType = 1014;
/**
 * Float component type.
 * @type {number}
 */
export const FloatType = 1015;
/**
 * HalfFloat component type.
 * @type {number}
 */
export const HalfFloatType = 1016;
/**
 * UnsignedShort4444 component type.
 * @type {number}
 */
export const UnsignedShort4444Type = 1017;
/**
 * UnsignedShort5551 component type.
 * @type {number}
 */
export const UnsignedShort5551Type = 1018;
/**
 * UnsignedInt248 component type.
 * @type {number}
 */
export const UnsignedInt248Type = 1020;
/**
 * Float16 buffer attribute alias.
 * @type {number}
 */
export const Float16BufferAttribute = 1016;
/**
 * Alpha texture format.
 * @type {number}
 */
export const AlphaFormat = 1021;
/**
 * RGB texture format.
 * @type {number}
 */
export const RGBFormat = 1022;
/**
 * RGBA texture format.
 * @type {number}
 */
export const RGBAFormat = 1023;
/**
 * Luminance texture format.
 * @type {number}
 */
export const LuminanceFormat = 1024;
/**
 * LuminanceAlpha texture format.
 * @type {number}
 */
export const LuminanceAlphaFormat = 1025;
/**
 * Depth texture format.
 * @type {number}
 */
export const DepthFormat = 1026;
/**
 * DepthStencil texture format.
 * @type {number}
 */
export const DepthStencilFormat = 1027;
/**
 * Red texture format.
 * @type {number}
 */
export const RedFormat = 1028;
/**
 * RedInteger texture format.
 * @type {number}
 */
export const RedIntegerFormat = 1029;
/**
 * RG texture format.
 * @type {number}
 */
export const RGFormat = 1030;
/**
 * RGInteger texture format.
 * @type {number}
 */
export const RGIntegerFormat = 1031;
/**
 * RGBAInteger texture format.
 * @type {number}
 */
export const RGBAIntegerFormat = 1033;
/**
 * RGB S3TC DXT1  texture format.
 * @type {number}
 */
export const RGB_S3TC_DXT1_Format = 33777;
/**
 * RGBA S3TC DXT1  texture format.
 * @type {number}
 */
export const RGBA_S3TC_DXT1_Format = 33778;
/**
 * RGBA S3TC DXT3  texture format.
 * @type {number}
 */
export const RGBA_S3TC_DXT3_Format = 33779;
/**
 * RGBA S3TC DXT5  texture format.
 * @type {number}
 */
export const RGBA_S3TC_DXT5_Format = 33780;
/**
 * RGBA ASTC 4x4  texture format.
 * @type {number}
 */
export const RGBA_ASTC_4x4_Format = 37808;
/**
 * RGB PVRTC 4BPPV1  texture format.
 * @type {number}
 */
export const RGB_PVRTC_4BPPV1_Format = 35841;
/**
 * RGBA PVRTC 4BPPV1  texture format.
 * @type {number}
 */
export const RGBA_PVRTC_4BPPV1_Format = 35842;
/**
 * RGBA ETC2 EAC  texture format.
 * @type {number}
 */
export const RGBA_ETC2_EAC_Format = 37499;
/**
 * Do not convert texture color values.
 * @type {string}
 */
export const NoColorSpace = '';
/**
 * Convert sRGB-encoded values into linear working space.
 * @type {string}
 */
export const SRGBColorSpace = 'srgb';
/**
 * Use linear sRGB color primaries.
 * @type {string}
 */
export const LinearSRGBColorSpace = 'srgb-linear';
/**
 * Convert Display P3 values into linear working space.
 * @type {string}
 */
export const DisplayP3ColorSpace = 'display-p3';
/**
 * Use linear Display P3 color primaries.
 * @type {string}
 */
export const LinearDisplayP3ColorSpace = 'display-p3-linear';
/**
 * Write linear values without tone mapping.
 * @type {number}
 */
export const NoToneMapping = 0;
/**
 * Apply a linear exposure transform.
 * @type {number}
 */
export const LinearToneMapping = 1;
/**
 * Compress highlights with the Reinhard curve.
 * @type {number}
 */
export const ReinhardToneMapping = 2;
/**
 * Compress highlights with the Cineon curve.
 * @type {number}
 */
export const CineonToneMapping = 3;
/**
 * Use the ACES filmic tone curve.
 * @type {number}
 */
export const ACESFilmicToneMapping = 4;
/**
 * Use the AgX display-referred tone curve.
 * @type {number}
 */
export const AgXToneMapping = 6;
/**
 * Preserve chroma with a neutral highlight rolloff.
 * @type {number}
 */
export const NeutralToneMapping = 7;
/**
 * Use basic shadow-map filtering.
 * @type {number}
 */
export const BasicShadowMap = 0;
/**
 * Use percentage-closer shadow filtering.
 * @type {number}
 */
export const PCFShadowMap = 1;
/**
 * Use percentage-closer filtering with soft edges.
 * @type {number}
 */
export const PCFSoftShadowMap = 2;
/**
 * Use variance shadow maps.
 * @type {number}
 */
export const VSMShadowMap = 3;
/**
 * Mark buffer contents for infrequent changes.
 * @type {number}
 */
export const StaticDrawUsage = 35044;
/**
 * Mark buffer contents for frequent changes.
 * @type {number}
 */
export const DynamicDrawUsage = 35048;
/**
 * Mark buffer contents for streaming updates.
 * @type {number}
 */
export const StreamDrawUsage = 35040;
/**
 * Draw triangles as independent primitives.
 * @type {number}
 */
export const TrianglesDrawMode = 0;
/**
 * Draw triangles from a strip.
 * @type {number}
 */
export const TriangleStripDrawMode = 1;
/**
 * Draw triangles from a fan.
 * @type {number}
 */
export const TriangleFanDrawMode = 2;
/**
 * Blend animation values with normalized weights.
 * @type {number}
 */
export const NormalAnimationBlendMode = 2500;
/**
 * Add animation values to the current pose.
 * @type {number}
 */
export const AdditiveAnimationBlendMode = 2501;
/**
 * Play an animation once.
 * @type {number}
 */
export const LoopOnce = 2200;
/**
 * Repeat an animation from the beginning.
 * @type {number}
 */
export const LoopRepeat = 2201;
/**
 * Alternate forward and reverse animation playback.
 * @type {number}
 */
export const LoopPingPong = 2202;
/**
 * Hold each keyframe value until the next key.
 * @type {number}
 */
export const InterpolateDiscrete = 2300;
/**
 * Interpolate keyframe values linearly.
 * @type {number}
 */
export const InterpolateLinear = 2301;
/**
 * Interpolate keyframe values with smooth tangents.
 * @type {number}
 */
export const InterpolateSmooth = 2302;
/**
 * Use a zero slope at interval boundaries.
 * @type {number}
 */
export const ZeroSlopeEnd = 2399;
/**
 * Use zero curvature at interval boundaries.
 * @type {number}
 */
export const ZeroCurvatureEnd = 2400;
/**
 * Share tangent slope across a closed loop boundary.
 * @type {number}
 */
export const WrapAroundEnd = 2401;
/**
 * Use linear color encoding.
 * @type {number}
 */
export const LinearEncoding = 3000;
/**
 * Use sRGB color encoding.
 * @type {number}
 */
export const sRGBEncoding = 3001;
/**
 * Use an orbit camera motion type.
 * @type {number}
 */
export const Orbit = 0;
/**
 * Type identifier for a perspective camera.
 * @type {string}
 */
export const PerspectiveCameraType = 'PerspectiveCamera';
