export function logGamma(value: number): number {
  const coefficients = [
    676.5203681218851,
    -1259.1392167224028,
    771.3234287776531,
    -176.6150291621406,
    12.507343278686905,
    -0.13857109526572012,
    9.984369578019572e-6,
    1.5056327351493116e-7
  ];

  if (value < 0.5) {
    return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * value)) - logGamma(1 - value);
  }

  let x = 0.9999999999998099;
  const shifted = value - 1;
  for (let index = 0; index < coefficients.length; index += 1) {
    x += coefficients[index]! / (shifted + index + 1);
  }
  const t = shifted + coefficients.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(x);
}

function logBeta(a: number, b: number): number {
  return logGamma(a) + logGamma(b) - logGamma(a + b);
}

export function regularizedIncompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) {
    return 0;
  }
  if (x >= 1) {
    return 1;
  }

  const useSymmetry = x > (a + 1) / (a + b + 2);
  if (useSymmetry) {
    return 1 - regularizedIncompleteBeta(b, a, 1 - x);
  }

  const front = Math.exp(a * Math.log(x) + b * Math.log(1 - x) - logBeta(a, b)) / a;

  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < 1e-30) {
    d = 1e-30;
  }
  d = 1 / d;
  let fraction = d;

  for (let iteration = 1; iteration <= 200; iteration += 1) {
    const evenIndex = iteration * 2;
    let numerator = (iteration * (b - iteration) * x) / ((a + evenIndex - 1) * (a + evenIndex));
    d = 1 + numerator * d;
    if (Math.abs(d) < 1e-30) {
      d = 1e-30;
    }
    c = 1 + numerator / c;
    if (Math.abs(c) < 1e-30) {
      c = 1e-30;
    }
    d = 1 / d;
    fraction *= d * c;

    numerator = -((a + iteration) * (a + b + iteration) * x) / ((a + evenIndex) * (a + evenIndex + 1));
    d = 1 + numerator * d;
    if (Math.abs(d) < 1e-30) {
      d = 1e-30;
    }
    c = 1 + numerator / c;
    if (Math.abs(c) < 1e-30) {
      c = 1e-30;
    }
    d = 1 / d;
    const delta = d * c;
    fraction *= delta;
    if (Math.abs(delta - 1) < 1e-12) {
      break;
    }
  }

  return Math.max(0, Math.min(1, front * fraction));
}
