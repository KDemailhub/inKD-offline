/** Measured from the panoramas by scripts/skies/tones.cjs: what stands behind a page there. */
type RGB = [number, number, number];
export const SKY_TONES: Record<string, { mean: RGB; dark: number; bright: number; high: RGB; horizon: RGB; low: RGB }> = {
  aurora: { mean: [63,101,117], dark: 0.0108, bright: 0.5725, high: [0.409,0.576,0.597], horizon: [0.084,0.165,0.243], low: [0.157,0.277,0.41] },
  autumn: { mean: [178,157,125], dark: 0.1364, bright: 0.7859, high: [0.762,0.807,0.871], horizon: [0.56,0.432,0.243], low: [0.611,0.404,0.171] },
  cloudy: { mean: [182,187,171], dark: 0.2553, bright: 0.7301, high: [0.814,0.838,0.854], horizon: [0.694,0.704,0.578], low: [0.526,0.554,0.38] },
  core: { mean: [118,101,93], dark: 0.0326, bright: 0.3685, high: [0.279,0.243,0.235], horizon: [0.526,0.44,0.401], low: [0.381,0.332,0.311] },
  desert: { mean: [183,179,169], dark: 0.1704, bright: 0.7128, high: [0.68,0.77,0.881], horizon: [0.56,0.466,0.318], low: [0.784,0.584,0.349] },
  grass: { mean: [188,204,166], dark: 0.3717, bright: 0.8004, high: [0.787,0.839,0.891], horizon: [0.623,0.72,0.344], low: [0.636,0.73,0.312] },
  hole: { mean: [107,88,76], dark: 0.0072, bright: 0.2689, high: [0.421,0.349,0.312], horizon: [0.387,0.324,0.293], low: [0.308,0.27,0.25] },
  ice: { mean: [151,160,172], dark: 0.1033, bright: 0.695, high: [0.804,0.805,0.828], horizon: [0.56,0.606,0.669], low: [0.286,0.363,0.472] },
  jupiter: { mean: [107,94,85], dark: 0, bright: 0.43, high: [0.296,0.254,0.205], horizon: [0.7,0.616,0.569], low: [0.669,0.595,0.555] },
  mars: { mean: [184,142,116], dark: 0.1881, bright: 0.5318, high: [0.701,0.623,0.538], horizon: [0.694,0.462,0.355], low: [0.729,0.389,0.222] },
  moon: { mean: [68,63,64], dark: 0.0006, bright: 0.1819, high: [0.147,0.14,0.135], horizon: [0.407,0.386,0.397], low: [0.403,0.382,0.397] },
  nebula: { mean: [100,76,93], dark: 0.0016, bright: 0.4431, high: [0.507,0.368,0.434], horizon: [0.329,0.278,0.337], low: [0.318,0.3,0.373] },
  night: { mean: [61,72,90], dark: 0.0105, bright: 0.2037, high: [0.408,0.438,0.554], horizon: [0.107,0.162,0.187], low: [0.072,0.113,0.085] },
  ocean: { mean: [207,213,207], dark: 0.4541, bright: 0.8493, high: [0.818,0.837,0.844], horizon: [0.905,0.885,0.766], low: [0.66,0.74,0.759] },
  rain: { mean: [140,141,128], dark: 0.0991, bright: 0.4513, high: [0.527,0.549,0.566], horizon: [0.686,0.658,0.538], low: [0.334,0.352,0.256] },
  saturn: { mean: [178,173,158], dark: 0.209, bright: 0.6917, high: [0.569,0.551,0.502], horizon: [0.863,0.849,0.779], low: [0.802,0.72,0.581] },
  snow: { mean: [181,176,167], dark: 0.2853, bright: 0.6935, high: [0.654,0.687,0.737], horizon: [0.665,0.633,0.595], low: [0.658,0.628,0.623] },
  sunny: { mean: [178,190,166], dark: 0.2594, bright: 0.8234, high: [0.774,0.838,0.904], horizon: [0.6,0.639,0.424], low: [0.542,0.588,0.275] },
  sunset: { mean: [169,129,97], dark: 0.0146, bright: 0.6302, high: [0.879,0.71,0.636], horizon: [0.573,0.352,0.146], low: [0.191,0.105,0.035] },
  venus: { mean: [187,156,103], dark: 0.1313, bright: 0.6229, high: [0.883,0.784,0.576], horizon: [0.694,0.575,0.365], low: [0.523,0.362,0.194] },
};
