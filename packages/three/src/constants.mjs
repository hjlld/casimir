export const REVISION = '188-native';
export const FrontSide = 0, BackSide = 1, DoubleSide = 2;
export const NoBlending = 0, NormalBlending = 1, AdditiveBlending = 2,
  SubtractBlending = 3, MultiplyBlending = 4;
export const AddEquation = 100, SubtractEquation = 101, ReverseSubtractEquation = 102,
  MinEquation = 103, MaxEquation = 104;
export const ZeroFactor = 200, OneFactor = 201, SrcColorFactor = 202,
  OneMinusSrcColorFactor = 203, SrcAlphaFactor = 204, OneMinusSrcAlphaFactor = 205,
  DstAlphaFactor = 206, OneMinusDstAlphaFactor = 207, DstColorFactor = 208,
  OneMinusDstColorFactor = 209, SrcAlphaSaturateFactor = 210;
export const CullFaceNone = 0, CullFaceBack = 1, CullFaceFront = 2, CullFaceFrontBack = 3;
export const NeverDepth = 0, AlwaysDepth = 1, LessDepth = 2, LessEqualDepth = 3,
  EqualDepth = 4, GreaterEqualDepth = 5, GreaterDepth = 6, NotEqualDepth = 7;
export const NeverStencilFunc = 0, LessStencilFunc = 1, EqualStencilFunc = 2,
  LessEqualStencilFunc = 3, GreaterStencilFunc = 4, NotEqualStencilFunc = 5,
  GreaterEqualStencilFunc = 6, AlwaysStencilFunc = 7;
export const KeepStencilOp = 7680, ZeroStencilOp = 7681, ReplaceStencilOp = 7682,
  IncrementStencilOp = 7683, DecrementStencilOp = 7684, IncrementWrapStencilOp = 34055,
  DecrementWrapStencilOp = 34056, InvertStencilOp = 5386;
export const NotEqualCompareOp = 1, LessCompareOp = 2, EqualCompareOp = 3,
  LessEqualCompareOp = 4, GreaterCompareOp = 5, GreaterEqualCompareOp = 6,
  AlwaysCompareOp = 8;
export const RepeatWrapping = 1000, ClampToEdgeWrapping = 1001,
  MirroredRepeatWrapping = 1002;
export const NearestFilter = 1003, NearestMipmapNearestFilter = 1004,
  NearestMipmapLinearFilter = 1005, LinearFilter = 1006,
  LinearMipmapNearestFilter = 1007, LinearMipmapLinearFilter = 1008;
export const UnsignedByteType = 1009, ByteType = 1010, ShortType = 1011,
  UnsignedShortType = 1012, IntType = 1013, UnsignedIntType = 1014,
  FloatType = 1015, HalfFloatType = 1016, UnsignedShort4444Type = 1017,
  UnsignedShort5551Type = 1018, UnsignedInt248Type = 1020, Float16BufferAttribute = 1016;
export const AlphaFormat = 1021, RGBFormat = 1022, RGBAFormat = 1023,
  LuminanceFormat = 1024, LuminanceAlphaFormat = 1025, DepthFormat = 1026,
  DepthStencilFormat = 1027, RedFormat = 1028, RedIntegerFormat = 1029,
  RGFormat = 1030, RGIntegerFormat = 1031, RGBAIntegerFormat = 1033;
export const RGB_S3TC_DXT1_Format = 33777, RGBA_S3TC_DXT1_Format = 33778,
  RGBA_S3TC_DXT3_Format = 33779, RGBA_S3TC_DXT5_Format = 33780,
  RGBA_ASTC_4x4_Format = 37808, RGB_PVRTC_4BPPV1_Format = 35841,
  RGBA_PVRTC_4BPPV1_Format = 35842, RGBA_ETC2_EAC_Format = 37499;
export const NoColorSpace = '', SRGBColorSpace = 'srgb', LinearSRGBColorSpace = 'srgb-linear',
  DisplayP3ColorSpace = 'display-p3', LinearDisplayP3ColorSpace = 'display-p3-linear';
export const NoToneMapping = 0, LinearToneMapping = 1, ReinhardToneMapping = 2,
  CineonToneMapping = 3, ACESFilmicToneMapping = 4, AgXToneMapping = 6, NeutralToneMapping = 7;
export const BasicShadowMap = 0, PCFShadowMap = 1, PCFSoftShadowMap = 2, VSMShadowMap = 3;
export const StaticDrawUsage = 35044, DynamicDrawUsage = 35048, StreamDrawUsage = 35040;
export const TrianglesDrawMode = 0, TriangleStripDrawMode = 1, TriangleFanDrawMode = 2;
export const NormalAnimationBlendMode = 2500, AdditiveAnimationBlendMode = 2501;
export const LoopOnce = 2200, LoopRepeat = 2201, LoopPingPong = 2202;
export const InterpolateDiscrete = 2300, InterpolateLinear = 2301, InterpolateSmooth = 2302;
export const ZeroSlopeEnd = 2399, ZeroCurvatureEnd = 2400, WrapAroundEnd = 2401;
export const LinearEncoding = 3000, sRGBEncoding = 3001;
export const Orbit = 0, PerspectiveCameraType = 'PerspectiveCamera';
