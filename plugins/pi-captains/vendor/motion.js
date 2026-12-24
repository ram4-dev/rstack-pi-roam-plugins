var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: !0 });
};

// node_modules/framer-motion/dist/es/context/LayoutGroupContext.mjs
import { createContext } from "react";
var LayoutGroupContext, init_LayoutGroupContext = __esm({
  "node_modules/framer-motion/dist/es/context/LayoutGroupContext.mjs"() {
    "use client";
    LayoutGroupContext = /* @__PURE__ */ createContext({});
  }
});

// node_modules/framer-motion/dist/es/context/PresenceContext.mjs
import { createContext as createContext2 } from "react";
var PresenceContext, init_PresenceContext = __esm({
  "node_modules/framer-motion/dist/es/context/PresenceContext.mjs"() {
    "use client";
    PresenceContext = /* @__PURE__ */ createContext2(null);
  }
});

// node_modules/motion-utils/dist/es/array.mjs
function addUniqueItem(arr, item) {
  arr.indexOf(item) === -1 && arr.push(item);
}
function removeItem(arr, item) {
  let index = arr.indexOf(item);
  index > -1 && arr.splice(index, 1);
}
var init_array = __esm({
  "node_modules/motion-utils/dist/es/array.mjs"() {
  }
});

// node_modules/motion-utils/dist/es/clamp.mjs
var clamp, init_clamp = __esm({
  "node_modules/motion-utils/dist/es/clamp.mjs"() {
    clamp = (min, max, v) => v > max ? max : v < min ? min : v;
  }
});

// node_modules/motion-utils/dist/es/format-error-message.mjs
function formatErrorMessage(message, errorCode) {
  return errorCode ? `${message}. For more information and steps for solving, visit https://motion.dev/troubleshooting/${errorCode}` : message;
}
var init_format_error_message = __esm({
  "node_modules/motion-utils/dist/es/format-error-message.mjs"() {
  }
});

// node_modules/motion-utils/dist/es/global-config.mjs
var MotionGlobalConfig, init_global_config = __esm({
  "node_modules/motion-utils/dist/es/global-config.mjs"() {
    MotionGlobalConfig = {};
  }
});

// node_modules/motion-utils/dist/es/is-numerical-string.mjs
var isNumericalString, init_is_numerical_string = __esm({
  "node_modules/motion-utils/dist/es/is-numerical-string.mjs"() {
    isNumericalString = (v) => /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?$/iu.test(v);
  }
});

// node_modules/motion-utils/dist/es/is-object.mjs
var isObject, init_is_object = __esm({
  "node_modules/motion-utils/dist/es/is-object.mjs"() {
    isObject = (value) => typeof value == "object" && value !== null;
  }
});

// node_modules/motion-utils/dist/es/is-zero-value-string.mjs
var isZeroValueString, init_is_zero_value_string = __esm({
  "node_modules/motion-utils/dist/es/is-zero-value-string.mjs"() {
    isZeroValueString = (v) => /^0[^.\s]+$/u.test(v);
  }
});

// node_modules/motion-utils/dist/es/memo.mjs
// @__NO_SIDE_EFFECTS__
function memo(callback) {
  let result;
  return () => (result === void 0 && (result = callback()), result);
}
var init_memo = __esm({
  "node_modules/motion-utils/dist/es/memo.mjs"() {
  }
});

// node_modules/motion-utils/dist/es/noop.mjs
var noop, init_noop = __esm({
  "node_modules/motion-utils/dist/es/noop.mjs"() {
    noop = /* @__NO_SIDE_EFFECTS__ */ (any) => any;
  }
});

// node_modules/motion-utils/dist/es/pipe.mjs
var pipe, init_pipe = __esm({
  "node_modules/motion-utils/dist/es/pipe.mjs"() {
    pipe = (...transformers) => transformers.reduce((a, b) => (v) => b(a(v)));
  }
});

// node_modules/motion-utils/dist/es/progress.mjs
var progress, init_progress = __esm({
  "node_modules/motion-utils/dist/es/progress.mjs"() {
    progress = /* @__NO_SIDE_EFFECTS__ */ (from, to, value) => {
      let range = to - from;
      return range ? (value - from) / range : 1;
    };
  }
});

// node_modules/motion-utils/dist/es/subscription-manager.mjs
var SubscriptionManager, init_subscription_manager = __esm({
  "node_modules/motion-utils/dist/es/subscription-manager.mjs"() {
    init_array();
    SubscriptionManager = class {
      constructor() {
        this.subscriptions = [];
      }
      add(handler) {
        return addUniqueItem(this.subscriptions, handler), () => this.remove(handler);
      }
      remove(handler) {
        removeItem(this.subscriptions, handler);
      }
      notify(a, b, c) {
        let numSubscriptions = this.subscriptions.length;
        if (numSubscriptions)
          if (numSubscriptions === 1)
            this.subscriptions[0](a, b, c);
          else
            for (let i = 0; i < numSubscriptions; i++) {
              let handler = this.subscriptions[i];
              handler && handler(a, b, c);
            }
      }
      getSize() {
        return this.subscriptions.length;
      }
      clear() {
        this.subscriptions.length = 0;
      }
    };
  }
});

// node_modules/motion-utils/dist/es/time-conversion.mjs
var secondsToMilliseconds, millisecondsToSeconds, init_time_conversion = __esm({
  "node_modules/motion-utils/dist/es/time-conversion.mjs"() {
    secondsToMilliseconds = /* @__NO_SIDE_EFFECTS__ */ (seconds) => seconds * 1e3, millisecondsToSeconds = /* @__NO_SIDE_EFFECTS__ */ (milliseconds) => milliseconds / 1e3;
  }
});

// node_modules/motion-utils/dist/es/velocity-per-second.mjs
var velocityPerSecond, init_velocity_per_second = __esm({
  "node_modules/motion-utils/dist/es/velocity-per-second.mjs"() {
    velocityPerSecond = /* @__NO_SIDE_EFFECTS__ */ (velocity, frameDuration) => frameDuration ? velocity * (1e3 / frameDuration) : 0;
  }
});

// node_modules/motion-utils/dist/es/warn-once.mjs
function warnOnce(condition, message, errorCode) {
  condition || warned.has(message) || (console.warn(formatErrorMessage(message, errorCode)), warned.add(message));
}
var warned, init_warn_once = __esm({
  "node_modules/motion-utils/dist/es/warn-once.mjs"() {
    init_format_error_message();
    warned = /* @__PURE__ */ new Set();
  }
});

// node_modules/motion-utils/dist/es/easing/cubic-bezier.mjs
// @__NO_SIDE_EFFECTS__
function cubicBezier(mX1, mY1, mX2, mY2) {
  return mX1 === mY1 && mX2 === mY2 ? noop : (x) => {
    let lowerBound = 0, upperBound = 1, t = x;
    for (let i = 0; ; i++) {
      t >= lowerBound && t <= upperBound || (t = (lowerBound + upperBound) / 2);
      let currentX = calcBezier(t, mX1, mX2) - x;
      if (currentX * currentX < 1e-28 || i === 40)
        break;
      currentX > 0 ? upperBound = t : lowerBound = t, t -= currentX * 1e-7 / (calcBezier(t + 1e-7, mX1, mX2) - x - currentX);
    }
    return calcBezier(t, mY1, mY2);
  };
}
var calcBezier, init_cubic_bezier = __esm({
  "node_modules/motion-utils/dist/es/easing/cubic-bezier.mjs"() {
    init_noop();
    calcBezier = (t, a1, a2) => t * (3 * (1 - t) * ((1 - t) * a1 + t * a2) + t * t);
  }
});

// node_modules/motion-utils/dist/es/easing/modifiers/mirror.mjs
var mirrorEasing, init_mirror = __esm({
  "node_modules/motion-utils/dist/es/easing/modifiers/mirror.mjs"() {
    mirrorEasing = /* @__NO_SIDE_EFFECTS__ */ (easing) => (p) => p <= 0.5 ? easing(2 * p) / 2 : (2 - easing(2 * (1 - p))) / 2;
  }
});

// node_modules/motion-utils/dist/es/easing/modifiers/reverse.mjs
var reverseEasing, init_reverse = __esm({
  "node_modules/motion-utils/dist/es/easing/modifiers/reverse.mjs"() {
    reverseEasing = /* @__NO_SIDE_EFFECTS__ */ (easing) => (p) => 1 - easing(1 - p);
  }
});

// node_modules/motion-utils/dist/es/easing/back.mjs
var backOut, backIn, backInOut, init_back = __esm({
  "node_modules/motion-utils/dist/es/easing/back.mjs"() {
    init_cubic_bezier();
    init_mirror();
    init_reverse();
    backOut = /* @__PURE__ */ cubicBezier(0.33, 1.53, 0.69, 0.99), backIn = /* @__PURE__ */ reverseEasing(backOut), backInOut = /* @__PURE__ */ mirrorEasing(backIn);
  }
});

// node_modules/motion-utils/dist/es/easing/anticipate.mjs
var anticipate, init_anticipate = __esm({
  "node_modules/motion-utils/dist/es/easing/anticipate.mjs"() {
    init_back();
    anticipate = (p) => p >= 1 ? 1 : (p *= 2) < 1 ? 0.5 * backIn(p) : 0.5 * (2 - Math.pow(2, -10 * (p - 1)));
  }
});

// node_modules/motion-utils/dist/es/easing/circ.mjs
var circIn, circOut, circInOut, init_circ = __esm({
  "node_modules/motion-utils/dist/es/easing/circ.mjs"() {
    init_mirror();
    init_reverse();
    circIn = (p) => 1 - Math.sin(Math.acos(p)), circOut = /* @__PURE__ */ reverseEasing(circIn), circInOut = /* @__PURE__ */ mirrorEasing(circIn);
  }
});

// node_modules/motion-utils/dist/es/easing/ease.mjs
var easeIn, easeOut, easeInOut, init_ease = __esm({
  "node_modules/motion-utils/dist/es/easing/ease.mjs"() {
    init_cubic_bezier();
    easeIn = /* @__PURE__ */ cubicBezier(0.42, 0, 1, 1), easeOut = /* @__PURE__ */ cubicBezier(0, 0, 0.58, 1), easeInOut = /* @__PURE__ */ cubicBezier(0.42, 0, 0.58, 1);
  }
});

// node_modules/motion-utils/dist/es/easing/utils/is-easing-array.mjs
var isEasingArray, init_is_easing_array = __esm({
  "node_modules/motion-utils/dist/es/easing/utils/is-easing-array.mjs"() {
    isEasingArray = /* @__NO_SIDE_EFFECTS__ */ (ease2) => Array.isArray(ease2) && typeof ease2[0] != "number";
  }
});

// node_modules/motion-utils/dist/es/easing/utils/is-bezier-definition.mjs
var isBezierDefinition, init_is_bezier_definition = __esm({
  "node_modules/motion-utils/dist/es/easing/utils/is-bezier-definition.mjs"() {
    isBezierDefinition = /* @__NO_SIDE_EFFECTS__ */ (easing) => Array.isArray(easing) && typeof easing[0] == "number";
  }
});

// node_modules/motion-utils/dist/es/easing/utils/map.mjs
var easingLookup, isValidEasing, easingDefinitionToFunction, init_map = __esm({
  "node_modules/motion-utils/dist/es/easing/utils/map.mjs"() {
    init_noop();
    init_anticipate();
    init_back();
    init_circ();
    init_cubic_bezier();
    init_ease();
    init_is_bezier_definition();
    easingLookup = {
      linear: noop,
      easeIn,
      easeInOut,
      easeOut,
      circIn,
      circInOut,
      circOut,
      backIn,
      backInOut,
      backOut,
      anticipate
    }, isValidEasing = (easing) => typeof easing == "string", easingDefinitionToFunction = (definition) => {
      if (isBezierDefinition(definition)) {
        typeof process < "u";
        let [x1, y1, x2, y2] = definition;
        return cubicBezier(x1, y1, x2, y2);
      } else if (isValidEasing(definition))
        return typeof process < "u", easingLookup[definition];
      return definition;
    };
  }
});

// node_modules/motion-utils/dist/es/index.mjs
var init_es = __esm({
  "node_modules/motion-utils/dist/es/index.mjs"() {
    init_array();
    init_clamp();
    init_global_config();
    init_is_numerical_string();
    init_is_object();
    init_is_zero_value_string();
    init_memo();
    init_noop();
    init_pipe();
    init_progress();
    init_subscription_manager();
    init_time_conversion();
    init_velocity_per_second();
    init_warn_once();
    init_circ();
    init_ease();
    init_is_bezier_definition();
    init_is_easing_array();
    init_map();
  }
});

// node_modules/motion-dom/dist/es/frameloop/frame-data.mjs
var frameData, init_frame_data = __esm({
  "node_modules/motion-dom/dist/es/frameloop/frame-data.mjs"() {
    frameData = {
      delta: 0,
      timestamp: 0,
      isProcessing: !1
    };
  }
});

// node_modules/motion-dom/dist/es/frameloop/sync-time.mjs
function clearTime() {
  now = void 0;
}
var now, time, init_sync_time = __esm({
  "node_modules/motion-dom/dist/es/frameloop/sync-time.mjs"() {
    init_es();
    init_frame_data();
    time = {
      now: () => (now === void 0 && time.set(frameData.isProcessing || MotionGlobalConfig.useManualTiming ? frameData.timestamp : performance.now()), now),
      set: (newTime) => {
        now = newTime, queueMicrotask(clearTime);
      }
    };
  }
});

// node_modules/motion-dom/dist/es/animation/generators/utils/velocity.mjs
function getGeneratorVelocity(resolveValue, t, current) {
  let prevT = Math.max(t - velocitySampleDuration, 0);
  return velocityPerSecond(current - resolveValue(prevT), t - prevT);
}
function calcGeneratorVelocity(generator, t, initialVelocity = 0) {
  return t <= 0 ? initialVelocity : generator.velocity ? generator.velocity(t) : getGeneratorVelocity((s) => generator.next(s).value, t, generator.next(t).value);
}
var velocitySampleDuration, init_velocity = __esm({
  "node_modules/motion-dom/dist/es/animation/generators/utils/velocity.mjs"() {
    init_es();
    velocitySampleDuration = 5;
  }
});

// node_modules/motion-dom/dist/es/render/dom/is-css-var.mjs
var isCSSVar, init_is_css_var = __esm({
  "node_modules/motion-dom/dist/es/render/dom/is-css-var.mjs"() {
    isCSSVar = (name) => name.startsWith("--");
  }
});

// node_modules/motion-dom/dist/es/effects/style/output.mjs
function setStyle(element, name, value) {
  isCSSVar(name) ? element.style.setProperty(name, value) : element.style[name] = value;
}
var animateStyle, createStyleAnimation, init_output = __esm({
  "node_modules/motion-dom/dist/es/effects/style/output.mjs"() {
    init_is_css_var();
    animateStyle = (element, keyframes2, options) => element.animate(keyframes2, options), createStyleAnimation = (element, keyframes2, options) => new Animation(new KeyframeEffect(element, keyframes2, options));
  }
});

// node_modules/motion-dom/dist/es/animation/keyframes/get-final.mjs
function getFinalKeyframe(keyframes2, { repeat, repeatType = "loop" }, finalKeyframe, speed = 1) {
  let first, last2, numResolved = 0;
  for (let i = 0; i < keyframes2.length; i++) {
    let keyframe = keyframes2[i];
    keyframe !== null && (numResolved++ || (first = keyframe), last2 = keyframe);
  }
  let index = speed < 0 || repeat && repeatType !== "loop" && repeat % 2 === 1 ? 0 : numResolved - 1;
  return !index || finalKeyframe === void 0 ? index ? last2 : first : finalKeyframe;
}
var init_get_final = __esm({
  "node_modules/motion-dom/dist/es/animation/keyframes/get-final.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/animation/waapi/utils/linear.mjs
var generateLinearEasing, init_linear = __esm({
  "node_modules/motion-dom/dist/es/animation/waapi/utils/linear.mjs"() {
    generateLinearEasing = (easing, duration, resolution = 10) => {
      let points = "", numPoints = Math.max(Math.round(duration / resolution), 2);
      for (let i = 0; i < numPoints; i++)
        points += Math.round(easing(i / (numPoints - 1)) * 1e4) / 1e4 + ", ";
      return `linear(${points.substring(0, points.length - 2)})`;
    };
  }
});

// node_modules/motion-dom/dist/es/animation/generators/utils/calc-duration.mjs
function calcGeneratorDuration(generator, timeStep = 50, maxDuration2 = 2e4, keyframes2) {
  let duration = 0, state = generator.next(duration);
  for (keyframes2?.push(state.value); !state.done && duration < maxDuration2; )
    duration += timeStep, state = generator.next(duration), keyframes2?.push(state.value);
  return duration >= maxDuration2 ? 1 / 0 : duration;
}
var init_calc_duration = __esm({
  "node_modules/motion-dom/dist/es/animation/generators/utils/calc-duration.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/animation/generators/utils/create-generator-easing.mjs
function createGeneratorEasing(options, scale2 = 100, createGenerator) {
  let { keyframes: k, velocity: v } = options, delta = k && k[k.length - 1] - k[0], generator = createGenerator({
    ...options,
    velocity: v && delta ? v * scale2 / delta : v,
    keyframes: [0, scale2]
  }), duration = Math.min(calcGeneratorDuration(generator), 2e4);
  return {
    type: "keyframes",
    ease: (progress2) => generator.next(duration * progress2).value / scale2,
    duration: millisecondsToSeconds(duration)
  };
}
var init_create_generator_easing = __esm({
  "node_modules/motion-dom/dist/es/animation/generators/utils/create-generator-easing.mjs"() {
    init_es();
    init_calc_duration();
  }
});

// node_modules/motion-dom/dist/es/animation/generators/spring.mjs
function overdampedFreqScale(dampingRatio, criticalFreqTime) {
  if (!(dampingRatio > 1))
    return 1;
  let root2 = Math.sqrt(dampingRatio * dampingRatio - 1), slow = dampingRatio - root2, fast = dampingRatio + root2, target = 2 * root2 * Math.exp(-criticalFreqTime) * (1 + criticalFreqTime);
  return approximateRoot((freqTime) => fast * Math.exp(-slow * freqTime) - slow * Math.exp(-fast * freqTime) - target, (freqTime) => Math.exp(-fast * freqTime) - Math.exp(-slow * freqTime), criticalFreqTime) / criticalFreqTime;
}
function calcAngularFreq(undampedFreq, dampingRatio) {
  return undampedFreq * Math.sqrt(1 - dampingRatio * dampingRatio);
}
function approximateRoot(envelope, derivative, initialGuess) {
  let result = initialGuess;
  for (let i = 1; i < rootIterations; i++)
    result = result - envelope(result) / derivative(result);
  return result;
}
function findSpring({ duration = defaultDuration, bounce = defaultBounce }) {
  let envelope, derivative, dampingRatio = bounceToDampingRatio(bounce);
  duration = clamp(minDuration, maxDuration, millisecondsToSeconds(duration)), dampingRatio < 1 ? (envelope = (undampedFreq2) => {
    let exponentialDecay = undampedFreq2 * dampingRatio, delta = exponentialDecay * duration, b = calcAngularFreq(undampedFreq2, dampingRatio), c = Math.exp(-delta);
    return safeMin - exponentialDecay / b * c;
  }, derivative = (undampedFreq2) => {
    let delta = undampedFreq2 * dampingRatio * duration, e = dampingRatio * dampingRatio * undampedFreq2 * undampedFreq2 * duration, f = Math.exp(-delta), g = calcAngularFreq(undampedFreq2 * undampedFreq2, dampingRatio);
    return (-envelope(undampedFreq2) + safeMin > 0 ? -1 : 1) * -e * f / g;
  }) : (envelope = (undampedFreq2) => {
    let a = Math.exp(-undampedFreq2 * duration), b = undampedFreq2 * duration + 1;
    return -safeMin + a * b;
  }, derivative = (undampedFreq2) => {
    let a = Math.exp(-undampedFreq2 * duration), b = -undampedFreq2 * (duration * duration);
    return a * b;
  });
  let initialGuess = 5 / duration, criticalFreq = approximateRoot(envelope, derivative, initialGuess), undampedFreq = criticalFreq * overdampedFreqScale(dampingRatio, criticalFreq * duration), stiffness = undampedFreq * undampedFreq;
  return {
    stiffness,
    damping: dampingRatio * 2 * Math.sqrt(stiffness),
    duration: secondsToMilliseconds(duration)
  };
}
function resolvePhysics(value, canBeZero) {
  if (isValidPhysics(value, canBeZero))
    return value;
}
function getSpringOptions(options) {
  let validStiffness = resolvePhysics(options.stiffness), validDamping = resolvePhysics(options.damping, !0), validMass = resolvePhysics(options.mass), springOptions = {
    ...options,
    stiffness: validStiffness ?? defaultStiffness,
    damping: validDamping ?? defaultDamping,
    mass: validMass ?? defaultMass,
    isResolvedFromDuration: !1,
    // stiffness/damping/mass overrides duration/bounce
    isTimeDefined: (validStiffness ?? validDamping ?? validMass) === void 0 && (options.duration !== void 0 || options.bounce !== void 0)
  };
  if (springOptions.isTimeDefined) {
    if (options.visualDuration) {
      let dampingRatio = bounceToDampingRatio(options.bounce || 0), root2 = 2 * Math.PI / (options.visualDuration * 1.2) * overdampedFreqScale(dampingRatio, 2 * Math.PI / 1.2);
      springOptions.stiffness = root2 * root2, springOptions.damping = 2 * dampingRatio * Math.sqrt(springOptions.stiffness);
    } else
      Object.assign(springOptions, findSpring(springOptions)), springOptions.isResolvedFromDuration = !0;
    (!isValidPhysics(springOptions.stiffness) || !isValidPhysics(springOptions.damping, !0)) && (springOptions.stiffness = defaultStiffness, springOptions.damping = defaultDamping);
  }
  return springOptions;
}
function springGenerator(optionsOrVisualDuration = defaultVisualDuration, bounce = defaultBounce) {
  let options = typeof optionsOrVisualDuration != "object" ? {
    visualDuration: optionsOrVisualDuration,
    keyframes: [0, 1],
    bounce
  } : optionsOrVisualDuration, origin = options.keyframes[0], target = options.keyframes[options.keyframes.length - 1], state = { done: !1, value: origin }, { stiffness, damping, mass, duration, isResolvedFromDuration, isTimeDefined } = getSpringOptions(options), inheritVelocity = (velocity) => isResolvedFromDuration ? 0 : -millisecondsToSeconds(velocity), dampingRatio = damping / (2 * Math.sqrt(stiffness * mass)), undampedAngularFreq = millisecondsToSeconds(Math.sqrt(stiffness / mass)), decay = dampingRatio * undampedAngularFreq, s = {
    target,
    delta: target - origin,
    velocity: inheritVelocity(options.velocity) || 0,
    restSpeed: 0,
    restDelta: 0
  }, setRestThresholds = () => {
    let isGranularScale = Math.abs(s.delta) < 5;
    s.restSpeed = options.restSpeed || (isGranularScale ? restSpeedGranular : restSpeedDefault), s.restDelta = options.restDelta || (isGranularScale ? restDeltaGranular : restDeltaDefault);
  };
  setRestThresholds();
  let resolveSpring, resolveVelocity, update;
  if (dampingRatio < 1) {
    let angularFreq = calcAngularFreq(undampedAngularFreq, dampingRatio), c = { A: 0, sinC: 0, cosC: 0, t: -1, env: 0, sin: 0, cos: 0 };
    update = () => {
      c.A = (s.velocity + decay * s.delta) / angularFreq, c.sinC = decay * c.A + s.delta * angularFreq, c.cosC = decay * s.delta - c.A * angularFreq;
    };
    let sample = (t) => {
      t !== c.t && (c.t = t, c.env = Math.exp(-decay * t), c.sin = Math.sin(angularFreq * t), c.cos = Math.cos(angularFreq * t));
    };
    resolveSpring = (t) => (sample(t), s.target - c.env * (c.A * c.sin + s.delta * c.cos)), resolveVelocity = (t) => (sample(t), c.env * (c.sinC * c.sin + c.cosC * c.cos));
  } else if (dampingRatio === 1) {
    let c = { C: 0 };
    update = () => {
      c.C = s.velocity + undampedAngularFreq * s.delta;
    }, resolveSpring = (t) => s.target - Math.exp(-undampedAngularFreq * t) * (s.delta + c.C * t), resolveVelocity = (t) => Math.exp(-undampedAngularFreq * t) * (undampedAngularFreq * c.C * t - s.velocity);
  } else {
    let dampedAngularFreq = undampedAngularFreq * Math.sqrt(dampingRatio * dampingRatio - 1), slow = decay - dampedAngularFreq, fast = decay + dampedAngularFreq, limit = dampedAngularFreq < 1 || isTimeDefined ? 1 / 0 : 300 / dampedAngularFreq, decayAt = (rate, t) => Math.exp(t > limit ? (decay - rate) * limit - decay * t : -rate * t), c = { S: 0, F: 0 };
    update = () => {
      let P = (s.velocity + decay * s.delta) / dampedAngularFreq;
      c.S = (s.delta + P) / 2, c.F = (s.delta - P) / 2;
    }, resolveSpring = (t) => s.target - c.S * decayAt(slow, t) - c.F * decayAt(fast, t), resolveVelocity = (t) => slow * c.S * decayAt(slow, t) + fast * c.F * decayAt(fast, t);
  }
  update();
  let calculatedDuration = isResolvedFromDuration && duration || null, generator = {
    calculatedDuration,
    /**
     * Aim the spring at a new target from its current position and
     * velocity, reusing the resolved physics and closures.
     */
    retarget: (keyframes2, newVelocity) => {
      s.target = keyframes2[keyframes2.length - 1], s.delta = s.target - keyframes2[0], s.velocity = inheritVelocity(newVelocity), options.restSpeed && options.restDelta || setRestThresholds(), generator.calculatedDuration = calculatedDuration, state.done = !1, update();
    },
    velocity: (t) => secondsToMilliseconds(resolveVelocity(t)),
    next: (t) => {
      let current = resolveSpring(t);
      if (isResolvedFromDuration)
        state.done = t >= duration;
      else {
        let currentVelocity = secondsToMilliseconds(resolveVelocity(t));
        state.done = Math.abs(currentVelocity) <= s.restSpeed && Math.abs(s.target - current) <= s.restDelta;
      }
      return state.value = state.done ? s.target : current, state;
    },
    toString: () => {
      let easingDuration = Math.min(calcGeneratorDuration(generator), 2e4), easing = generateLinearEasing((progress2) => generator.next(easingDuration * progress2).value, easingDuration, 30);
      return easingDuration + "ms " + easing;
    }
  };
  return generator;
}
var defaultStiffness, defaultDamping, defaultMass, defaultDuration, defaultBounce, defaultVisualDuration, restSpeedGranular, restSpeedDefault, restDeltaGranular, restDeltaDefault, minDuration, maxDuration, minDamping, bounceToDampingRatio, rootIterations, safeMin, isValidPhysics, spring, init_spring = __esm({
  "node_modules/motion-dom/dist/es/animation/generators/spring.mjs"() {
    init_es();
    init_linear();
    init_calc_duration();
    init_create_generator_easing();
    defaultStiffness = 100, defaultDamping = 10, defaultMass = 1, defaultDuration = 800, defaultBounce = 0.3, defaultVisualDuration = 0.3, restSpeedGranular = 0.01, restSpeedDefault = 2, restDeltaGranular = 5e-3, restDeltaDefault = 0.5, minDuration = 0.01, maxDuration = 10, minDamping = 0.05, bounceToDampingRatio = (bounce) => bounce < 0 ? 1 / Math.max(1 + bounce, minDamping) : Math.max(1 - bounce, minDamping);
    rootIterations = 12;
    safeMin = 1e-3;
    isValidPhysics = (value, canBeZero) => (canBeZero ? value >= 0 : value > 0) && value < 1 / 0;
    spring = /* @__PURE__ */ Object.assign(springGenerator, {
      applyToOptions: (options) => {
        let generatorOptions = createGeneratorEasing(options, 100, springGenerator);
        return options.ease = generatorOptions.ease, options.duration = secondsToMilliseconds(generatorOptions.duration), options.type = "keyframes", options;
      }
    });
  }
});

// node_modules/motion-dom/dist/es/animation/generators/inertia.mjs
function inertia({ keyframes: keyframes2, velocity = 0, power = 0.8, timeConstant = 325, bounceDamping = 10, bounceStiffness = 500, modifyTarget, min, max, restDelta = 0.5, restSpeed }) {
  let origin = keyframes2[0], state = {
    done: !1,
    value: origin
  }, isOutOfBounds = (v) => v < min || v > max, nearestBoundary = (v) => min === void 0 ? max : max === void 0 || Math.abs(min - v) < Math.abs(max - v) ? min : max, amplitude = power * velocity, ideal = origin + amplitude, target = modifyTarget ? modifyTarget(ideal) : ideal;
  target !== ideal && (amplitude = target - origin);
  let calcDelta = (t) => -amplitude * Math.exp(-t / timeConstant), applyFriction = (t) => {
    let delta = calcDelta(t);
    state.done = Math.abs(delta) <= restDelta, state.value = state.done ? target : t ? target + delta : origin;
  }, timeReachedBoundary, spring$1, checkCatchBoundary = (t) => {
    isOutOfBounds(state.value) && (timeReachedBoundary = t, spring$1 = spring({
      keyframes: [state.value, nearestBoundary(state.value)],
      /**
       * The friction curve is target + calcDelta(t), so its exact
       * derivative is -calcDelta(t) / timeConstant in units/ms,
       * converted here to the units/second expected by spring.
       */
      velocity: -calcDelta(t) / timeConstant * 1e3,
      damping: bounceDamping,
      stiffness: bounceStiffness,
      restDelta,
      restSpeed
    }));
  };
  return checkCatchBoundary(0), {
    calculatedDuration: null,
    next: (t) => {
      let hasUpdatedFrame = !1;
      return !spring$1 && timeReachedBoundary === void 0 && (hasUpdatedFrame = !0, applyFriction(t), checkCatchBoundary(t)), timeReachedBoundary !== void 0 && t >= timeReachedBoundary ? spring$1.next(t - timeReachedBoundary) : (!hasUpdatedFrame && applyFriction(t), state);
    }
  };
}
var init_inertia = __esm({
  "node_modules/motion-dom/dist/es/animation/generators/inertia.mjs"() {
    init_spring();
  }
});

// node_modules/motion-dom/dist/es/frameloop/order.mjs
var stepsOrder, init_order = __esm({
  "node_modules/motion-dom/dist/es/frameloop/order.mjs"() {
    stepsOrder = [
      "setup",
      // Compute
      "read",
      // Read
      "resolveKeyframes",
      // Write/Read/Write/Read
      "preUpdate",
      // Compute
      "update",
      // Compute
      "preRender",
      // Compute
      "render",
      // Write
      "postRender"
      // Compute
    ];
  }
});

// node_modules/motion-dom/dist/es/frameloop/render-step.mjs
function createRenderStep(runNextFrame) {
  let thisFrame = /* @__PURE__ */ new Set(), nextFrame2 = /* @__PURE__ */ new Set(), isProcessing = !1, flushNextFrame = !1, running, toKeepAlive = /* @__PURE__ */ new Set(), latestFrameData;
  function triggerCallback(callback) {
    toKeepAlive.has(callback) && (nextFrame2.add(callback), runNextFrame());
    try {
      (running = callback)(latestFrameData);
    } catch (error) {
      queueMicrotask(() => {
        throw error;
      });
    }
  }
  let step = {
    /**
     * Schedule a process to run on the next frame.
     */
    schedule: (callback, keepAlive = !1, immediate = !1) => {
      let addToCurrentFrame = immediate && isProcessing, queue = addToCurrentFrame ? thisFrame : nextFrame2;
      return keepAlive && toKeepAlive.add(callback), addToCurrentFrame && callback !== running && queue.delete(callback), queue.add(callback), callback;
    },
    /**
     * Cancel the provided callback from running on the next frame.
     */
    cancel: (callback) => {
      nextFrame2.delete(callback), toKeepAlive.delete(callback);
    },
    /**
     * Execute all schedule callbacks.
     */
    process: (frameData2) => {
      if (latestFrameData = frameData2, isProcessing) {
        flushNextFrame = !0;
        return;
      }
      isProcessing = !0;
      let prevFrame = thisFrame;
      thisFrame = nextFrame2, nextFrame2 = prevFrame, thisFrame.forEach(triggerCallback), thisFrame.clear(), running = void 0, isProcessing = !1, flushNextFrame && (flushNextFrame = !1, step.process(frameData2));
    }
  };
  return step;
}
var init_render_step = __esm({
  "node_modules/motion-dom/dist/es/frameloop/render-step.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/frameloop/batcher.mjs
function createRenderBatcher(scheduleNextBatch, allowKeepAlive, state = {
  delta: 0,
  timestamp: 0,
  isProcessing: !1
}) {
  let runNextFrame = !1, useDefaultElapsed = !0, flagRunNextFrame = () => runNextFrame = !0, steps = {}, schedule = {};
  for (let key of stepsOrder) {
    let step = steps[key] = createRenderStep(flagRunNextFrame);
    schedule[key] = (process2, keepAlive = !1, immediate = !1) => (runNextFrame || wake(), step.schedule(process2, keepAlive, immediate));
  }
  let { setup, read: read2, resolveKeyframes, preUpdate, update, preRender, render, postRender } = steps, processBatch = () => {
    let useManualTiming = MotionGlobalConfig.useManualTiming, timestamp = useManualTiming ? state.timestamp : performance.now();
    runNextFrame = !1, useManualTiming || (state.delta = useDefaultElapsed ? 1e3 / 60 : Math.max(Math.min(timestamp - state.timestamp, maxElapsed), 1)), state.timestamp = timestamp, state.isProcessing = !0, setup.process(state), read2.process(state), resolveKeyframes.process(state), preUpdate.process(state), update.process(state), preRender.process(state), render.process(state), postRender.process(state), state.isProcessing = !1, runNextFrame && allowKeepAlive && (useDefaultElapsed = !1, scheduleNextBatch(processBatch));
  }, wake = () => {
    runNextFrame = !0, useDefaultElapsed = !0, state.isProcessing || scheduleNextBatch(processBatch);
  };
  return { schedule, cancel: (process2) => {
    for (let i = 0; i < stepsOrder.length; i++)
      steps[stepsOrder[i]].cancel(process2);
  }, state, steps };
}
var maxElapsed, init_batcher = __esm({
  "node_modules/motion-dom/dist/es/frameloop/batcher.mjs"() {
    init_es();
    init_order();
    init_render_step();
    maxElapsed = 40;
  }
});

// node_modules/motion-dom/dist/es/frameloop/frame.mjs
var frameBatcher, frame, cancelFrame, frameSteps, init_frame = __esm({
  "node_modules/motion-dom/dist/es/frameloop/frame.mjs"() {
    init_es();
    init_batcher();
    init_frame_data();
    frameBatcher = /* @__PURE__ */ createRenderBatcher(typeof requestAnimationFrame < "u" ? requestAnimationFrame : noop, !0, frameData), frame = frameBatcher.schedule, cancelFrame = frameBatcher.cancel, frameSteps = frameBatcher.steps;
  }
});

// node_modules/motion-dom/dist/es/animation/drivers/frame.mjs
var frameloopDriver, init_frame2 = __esm({
  "node_modules/motion-dom/dist/es/animation/drivers/frame.mjs"() {
    init_sync_time();
    init_frame_data();
    init_frame();
    frameloopDriver = (update) => {
      let passTimestamp = ({ timestamp }) => update(timestamp);
      return {
        start: (keepAlive = !0) => frame.update(passTimestamp, keepAlive),
        stop: () => cancelFrame(passTimestamp),
        /**
         * If we're processing this frame we can use the
         * framelocked timestamp to keep things in sync.
         */
        now: () => frameData.isProcessing ? frameData.timestamp : time.now()
      };
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/utils/sanitize.mjs
var sanitize, init_sanitize = __esm({
  "node_modules/motion-dom/dist/es/value/types/utils/sanitize.mjs"() {
    sanitize = (v) => Math.round(v * 1e5) / 1e5;
  }
});

// node_modules/motion-dom/dist/es/animation/utils/is-css-variable.mjs
function containsCSSVariable(value) {
  return typeof value != "string" ? !1 : value.split("/*")[0].includes("var(--");
}
var checkStringStartsWith, isCSSVariableName, startsAsVariableToken, isCSSVariableToken, singleCssVariableRegex, init_is_css_variable = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/is-css-variable.mjs"() {
    checkStringStartsWith = (token) => (key) => typeof key == "string" && key.startsWith(token), isCSSVariableName = /* @__PURE__ */ checkStringStartsWith("--"), startsAsVariableToken = /* @__PURE__ */ checkStringStartsWith("var(--"), isCSSVariableToken = (value) => startsAsVariableToken(value) ? singleCssVariableRegex.test(value.split("/*")[0].trim()) : !1, singleCssVariableRegex = /var\(--(?:[\w-]+\s*|[\w-]+\s*,(?:\s*[^)(\s]|\s*\((?:[^)(]|\([^)(]*\))*\))+\s*)\)$/iu;
  }
});

// node_modules/motion-dom/dist/es/value/types/numbers/index.mjs
var test, number, alpha, scale, init_numbers = __esm({
  "node_modules/motion-dom/dist/es/value/types/numbers/index.mjs"() {
    init_es();
    test = (v) => typeof v == "number", number = {
      test,
      parse: parseFloat,
      transform: (v) => v
    }, alpha = {
      test,
      parse: parseFloat,
      transform: (v) => clamp(0, 1, v)
    }, scale = {
      test,
      parse: parseFloat,
      transform: (v) => v,
      default: 1
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/utils/float-regex.mjs
var floatRegex, init_float_regex = __esm({
  "node_modules/motion-dom/dist/es/value/types/utils/float-regex.mjs"() {
    floatRegex = /-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?/giu;
  }
});

// node_modules/motion-dom/dist/es/value/types/utils/single-color-regex.mjs
var singleColorRegex, init_single_color_regex = __esm({
  "node_modules/motion-dom/dist/es/value/types/utils/single-color-regex.mjs"() {
    singleColorRegex = /^(?:#[\da-f]{3,8}|(?:rgb|hsl)a?\((?:-?[\d.]+(?:e[-+]?\d+)?%?[,\s]+){2}-?[\d.]+(?:e[-+]?\d+)?%?\s*(?:[,/]\s*)?(?:(?:\b\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?)?%?\))$/iu;
  }
});

// node_modules/motion-dom/dist/es/value/types/color/utils.mjs
var isColorString, splitColor, init_utils = __esm({
  "node_modules/motion-dom/dist/es/value/types/color/utils.mjs"() {
    init_float_regex();
    init_single_color_regex();
    isColorString = (type, testProp) => (v) => !!(typeof v == "string" && singleColorRegex.test(v) && v.startsWith(type) || testProp && v != null && Object.prototype.hasOwnProperty.call(v, testProp)), splitColor = (aName, bName, cName) => (v) => {
      if (typeof v != "string")
        return v;
      let [a, b, c, alpha2] = v.match(floatRegex);
      return {
        [aName]: parseFloat(a),
        [bName]: parseFloat(b),
        [cName]: parseFloat(c),
        alpha: alpha2 !== void 0 ? parseFloat(alpha2) : 1
      };
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/color/rgba.mjs
var rgbUnit, rgbaTransform, rgba, init_rgba = __esm({
  "node_modules/motion-dom/dist/es/value/types/color/rgba.mjs"() {
    init_es();
    init_numbers();
    init_sanitize();
    init_utils();
    rgbUnit = {
      test: (v) => typeof v == "number",
      parse: parseFloat,
      transform: (v) => Math.round(clamp(0, 255, v))
    }, rgbaTransform = ({ red, green, blue, alpha: alpha$1 = 1 }) => "rgba(" + rgbUnit.transform(red) + ", " + rgbUnit.transform(green) + ", " + rgbUnit.transform(blue) + ", " + sanitize(alpha.transform(alpha$1)) + ")", rgba = {
      test: /* @__PURE__ */ isColorString("rgb", "red"),
      parse: /* @__PURE__ */ splitColor("red", "green", "blue"),
      transform: rgbaTransform
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/color/hex.mjs
function parseHex(v) {
  let size = v.length > 5 ? 2 : 1, alpha2 = channel(v, 3, size);
  return {
    red: parseInt(channel(v, 0, size), 16),
    green: parseInt(channel(v, 1, size), 16),
    blue: parseInt(channel(v, 2, size), 16),
    alpha: alpha2 ? parseInt(alpha2, 16) / 255 : 1
  };
}
var channel, hex, init_hex = __esm({
  "node_modules/motion-dom/dist/es/value/types/color/hex.mjs"() {
    init_rgba();
    init_utils();
    channel = (v, i, size) => {
      let c = v.substring(1 + i * size, 1 + (i + 1) * size);
      return size > 1 ? c : c + c;
    };
    hex = {
      test: /* @__PURE__ */ isColorString("#"),
      parse: parseHex,
      transform: rgbaTransform
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/numbers/units.mjs
var createUnitType, degrees, percent, px, vh, vw, progressPercentage, init_units = __esm({
  "node_modules/motion-dom/dist/es/value/types/numbers/units.mjs"() {
    createUnitType = /* @__NO_SIDE_EFFECTS__ */ (unit) => ({
      test: (v) => typeof v == "string" && v.endsWith(unit) && v.split(" ").length === 1,
      parse: parseFloat,
      transform: (v) => `${v}${unit}`
    }), degrees = /* @__PURE__ */ createUnitType("deg"), percent = /* @__PURE__ */ createUnitType("%"), px = /* @__PURE__ */ createUnitType("px"), vh = /* @__PURE__ */ createUnitType("vh"), vw = /* @__PURE__ */ createUnitType("vw"), progressPercentage = {
      ...percent,
      parse: (v) => percent.parse(v) / 100,
      transform: (v) => percent.transform(v * 100)
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/color/hsla.mjs
var hsla, init_hsla = __esm({
  "node_modules/motion-dom/dist/es/value/types/color/hsla.mjs"() {
    init_numbers();
    init_units();
    init_sanitize();
    init_utils();
    hsla = {
      test: /* @__PURE__ */ isColorString("hsl", "hue"),
      parse: /* @__PURE__ */ splitColor("hue", "saturation", "lightness"),
      transform: ({ hue, saturation, lightness, alpha: alpha$1 = 1 }) => "hsla(" + Math.round(hue) + ", " + percent.transform(sanitize(saturation)) + ", " + percent.transform(sanitize(lightness)) + ", " + sanitize(alpha.transform(alpha$1)) + ")"
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/color/index.mjs
var color, init_color = __esm({
  "node_modules/motion-dom/dist/es/value/types/color/index.mjs"() {
    init_hex();
    init_hsla();
    init_rgba();
    color = {
      test: (v) => rgba.test(v) || hex.test(v) || hsla.test(v),
      parse: (v) => rgba.test(v) ? rgba.parse(v) : hsla.test(v) ? hsla.parse(v) : hex.parse(v),
      transform: (v) => typeof v == "string" ? v : v.hasOwnProperty("red") ? rgba.transform(v) : hsla.transform(v),
      getAnimatableNone: (v) => {
        let parsed = color.parse(v);
        return parsed.alpha = 0, color.transform(parsed);
      }
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/complex/index.mjs
function test2(v) {
  return isNaN(v) && typeof v == "string" && hasComplexValues(v);
}
function hasComplexValues(value) {
  let asString = value.toString();
  return hasFloat.test(asString) || hasColor.test(asString);
}
function analyseComplexValue(value) {
  let originalValue = value.toString(), values = [], indexes = {
    color: [],
    number: [],
    var: []
  }, types = [], i = 0, split = originalValue.replace(complexRegex, (parsedValue) => (color.test(parsedValue) ? (indexes.color.push(i), types.push(COLOR_TOKEN), values.push(color.parse(parsedValue))) : parsedValue.startsWith(VAR_FUNCTION_TOKEN) ? (indexes.var.push(i), types.push(VAR_TOKEN), values.push(parsedValue)) : (indexes.number.push(i), types.push(NUMBER_TOKEN), values.push(parseFloat(parsedValue))), ++i, SPLIT_TOKEN)).split(SPLIT_TOKEN);
  return { values, split, indexes, types };
}
function parseComplexValue(v) {
  return analyseComplexValue(v).values;
}
function buildTransformer({ split, types }) {
  let numSections = split.length;
  return (v) => {
    let output = "";
    for (let i = 0; i < numSections; i++)
      if (output += split[i], v[i] !== void 0) {
        let type = types[i];
        type === NUMBER_TOKEN ? output += sanitize(v[i]) : type === COLOR_TOKEN ? output += color.transform(v[i]) : output += v[i];
      }
    return output;
  };
}
function createTransformer(source) {
  return buildTransformer(analyseComplexValue(source));
}
function getAnimatableNone(v) {
  let info = analyseComplexValue(v);
  return buildTransformer(info)(info.values.map((value, i) => convertToZero(value, info.split[i])));
}
var hasFloat, hasColor, NUMBER_TOKEN, COLOR_TOKEN, VAR_TOKEN, VAR_FUNCTION_TOKEN, SPLIT_TOKEN, complexRegex, convertToZero, complex, init_complex = __esm({
  "node_modules/motion-dom/dist/es/value/types/complex/index.mjs"() {
    init_color();
    init_sanitize();
    hasFloat = /-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?/, hasColor = /(?:#[\da-f]{3,8}|(?:rgb|hsl)a?\((?:-?[\d.]+(?:e[-+]?\d+)?%?[,\s]+){2}-?[\d.]+(?:e[-+]?\d+)?%?\s*(?:[,/]\s*)?(?:(?:\b\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?)?%?\))/i;
    NUMBER_TOKEN = "number", COLOR_TOKEN = "color", VAR_TOKEN = "var", VAR_FUNCTION_TOKEN = "var(", SPLIT_TOKEN = "${}", complexRegex = /var\s*\(\s*--(?:[\w-]+\s*|[\w-]+\s*,(?:\s*[^)(\s]|\s*\((?:[^)(]|\([^)(]*\))*\))+\s*)\)|#[\da-f]{3,8}|(?:rgb|hsl)a?\((?:-?[\d.]+(?:e[-+]?\d+)?%?[,\s]+){2}-?[\d.]+(?:e[-+]?\d+)?%?\s*(?:[,/]\s*)?(?:(?:\b\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?)?%?\)|-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?(?![a-z]*\()/giu;
    convertToZero = (value, splitBefore) => typeof value == "number" ? splitBefore?.trim().endsWith("/") ? value : 0 : color.test(value) ? color.getAnimatableNone(value) : value;
    complex = {
      test: test2,
      parse: parseComplexValue,
      createTransformer,
      getAnimatableNone
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/color/hsla-to-rgba.mjs
function hueToRgb(p, q, t) {
  return t < 0 && (t += 1), t > 1 && (t -= 1), t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
}
function hslaToRgba({ hue, saturation, lightness, alpha: alpha2 }) {
  hue /= 360, saturation /= 100, lightness /= 100;
  let red = 0, green = 0, blue = 0;
  if (!saturation)
    red = green = blue = lightness;
  else {
    let q = lightness < 0.5 ? lightness * (1 + saturation) : lightness + saturation - lightness * saturation, p = 2 * lightness - q;
    red = hueToRgb(p, q, hue + 1 / 3), green = hueToRgb(p, q, hue), blue = hueToRgb(p, q, hue - 1 / 3);
  }
  return {
    red: Math.round(red * 255),
    green: Math.round(green * 255),
    blue: Math.round(blue * 255),
    alpha: alpha2
  };
}
var init_hsla_to_rgba = __esm({
  "node_modules/motion-dom/dist/es/value/types/color/hsla-to-rgba.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/utils/mix/immediate.mjs
function mixImmediate(a, b) {
  return (p) => p > 0 ? b : a;
}
var init_immediate = __esm({
  "node_modules/motion-dom/dist/es/utils/mix/immediate.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/utils/mix/number.mjs
var mixNumber, createNumberMixer, init_number = __esm({
  "node_modules/motion-dom/dist/es/utils/mix/number.mjs"() {
    mixNumber = (from, to, progress2) => from + (to - from) * progress2, createNumberMixer = (from, to) => (p) => mixNumber(from, to, p);
  }
});

// node_modules/motion-dom/dist/es/utils/mix/color.mjs
function asRGBA(color2) {
  let type = getColorType(color2);
  if (!type)
    return !1;
  let model = type.parse(color2);
  return type === hsla && (model = hslaToRgba(model)), model;
}
var mixLinearColor, colorTypes, getColorType, mixColor, init_color2 = __esm({
  "node_modules/motion-dom/dist/es/utils/mix/color.mjs"() {
    init_hex();
    init_hsla();
    init_hsla_to_rgba();
    init_rgba();
    init_immediate();
    init_number();
    mixLinearColor = (from, to, v) => {
      let fromExpo = from * from, expo = v * (to * to - fromExpo) + fromExpo;
      return expo < 0 ? 0 : Math.sqrt(expo);
    }, colorTypes = [hex, rgba, hsla], getColorType = (v) => colorTypes.find((type) => type.test(v));
    mixColor = (from, to) => {
      let fromRGBA = asRGBA(from), toRGBA = asRGBA(to);
      if (!fromRGBA || !toRGBA)
        return mixImmediate(from, to);
      let blended = { ...fromRGBA };
      return (v) => (blended.red = mixLinearColor(fromRGBA.red, toRGBA.red, v), blended.green = mixLinearColor(fromRGBA.green, toRGBA.green, v), blended.blue = mixLinearColor(fromRGBA.blue, toRGBA.blue, v), blended.alpha = mixNumber(fromRGBA.alpha, toRGBA.alpha, v), rgba.transform(blended));
    };
  }
});

// node_modules/motion-dom/dist/es/utils/mix/visibility.mjs
function mixVisibility(origin, target) {
  return invisibleValues.has(origin) ? (p) => p <= 0 ? origin : target : (p) => p >= 1 ? target : origin;
}
var invisibleValues, init_visibility = __esm({
  "node_modules/motion-dom/dist/es/utils/mix/visibility.mjs"() {
    invisibleValues = /* @__PURE__ */ new Set(["none", "hidden"]);
  }
});

// node_modules/motion-dom/dist/es/utils/mix/complex.mjs
function getMixer(a) {
  return typeof a == "number" ? createNumberMixer : typeof a == "string" ? isCSSVariableToken(a) ? mixImmediate : color.test(a) ? mixColor : mixComplex : Array.isArray(a) ? mixArray : typeof a == "object" ? color.test(a) ? mixColor : mixObject : mixImmediate;
}
function mixArray(a, b) {
  let output = [...a], numValues = output.length, blendValue = a.map((v, i) => getMixer(v)(v, b[i]));
  return (p) => {
    for (let i = 0; i < numValues; i++)
      output[i] = blendValue[i](p);
    return output;
  };
}
function mixObject(a, b) {
  let output = { ...a, ...b }, blendValue = {};
  for (let key in output)
    a[key] !== void 0 && b[key] !== void 0 && (blendValue[key] = getMixer(a[key])(a[key], b[key]));
  return (v) => {
    for (let key in blendValue)
      output[key] = blendValue[key](v);
    return output;
  };
}
function matchOrder(origin, target) {
  let orderedOrigin = [], pointers = { color: 0, var: 0, number: 0 };
  for (let i = 0; i < target.values.length; i++) {
    let type = target.types[i], originIndex = origin.indexes[type][pointers[type]], originValue = origin.values[originIndex] ?? 0;
    orderedOrigin[i] = originValue, pointers[type]++;
  }
  return orderedOrigin;
}
var mixComplex, init_complex2 = __esm({
  "node_modules/motion-dom/dist/es/utils/mix/complex.mjs"() {
    init_es();
    init_is_css_variable();
    init_color();
    init_complex();
    init_color2();
    init_immediate();
    init_number();
    init_visibility();
    mixComplex = (origin, target) => {
      let originStats = analyseComplexValue(origin), targetStats = analyseComplexValue(target);
      return originStats.indexes.var.length === targetStats.indexes.var.length && originStats.indexes.color.length === targetStats.indexes.color.length && originStats.indexes.number.length >= targetStats.indexes.number.length ? invisibleValues.has(origin) && !targetStats.values.length || invisibleValues.has(target) && !originStats.values.length ? mixVisibility(origin, target) : pipe(mixArray(matchOrder(originStats, targetStats), targetStats.values), buildTransformer(targetStats)) : mixImmediate(origin, target);
    };
  }
});

// node_modules/motion-dom/dist/es/utils/mix/index.mjs
function mixUnit(from, to) {
  let a = unitValue.exec(from);
  if (!a)
    return;
  let b = unitValue.exec(to);
  if (!b || a[2] !== b[2])
    return;
  let unit = a[2], origin = parseFloat(a[1]), target = parseFloat(b[1]);
  return (p) => sanitize(mixNumber(origin, target, p)) + unit;
}
function mix(from, to, p) {
  if (typeof from == "number" && typeof to == "number" && typeof p == "number")
    return mixNumber(from, to, p);
  if (typeof from == "string" && typeof to == "string") {
    let mixer2 = mixUnit(from, to);
    if (mixer2)
      return mixer2;
  }
  return getMixer(from)(from, to);
}
var unitValue, init_mix = __esm({
  "node_modules/motion-dom/dist/es/utils/mix/index.mjs"() {
    init_sanitize();
    init_complex2();
    init_number();
    unitValue = /^(-?(?:\d+(?:\.\d*)?|\.\d+))([a-z%]*)$/iu;
  }
});

// node_modules/motion-dom/dist/es/utils/interpolate.mjs
function createMixers(output, ease2, customMixer) {
  let mixers = [], mixerFactory = MotionGlobalConfig.mix || mix, numMixers = output.length - 1;
  for (let i = 0; i < numMixers; i++) {
    let mixer = customMixer?.(output[i], output[i + 1]) || mixerFactory(output[i], output[i + 1]);
    if (ease2) {
      let easingFunction = Array.isArray(ease2) ? ease2[i] || noop : ease2;
      mixer = pipe(easingFunction, mixer);
    }
    mixers.push(mixer);
  }
  return mixers;
}
function interpolate(input, output, { clamp: isClamp = !0, ease: ease2, mixer } = {}) {
  let inputLength = input.length;
  if (inputLength === 1)
    return () => output[0];
  if (inputLength === 2 && output[0] === output[1])
    return () => output[1];
  let isZeroDeltaRange = input[0] === input[1];
  input[0] > input[inputLength - 1] && (input = [...input].reverse(), output = [...output].reverse());
  let mixers = createMixers(output, ease2, mixer), numMixers = mixers.length, interpolator = (v) => {
    if (isZeroDeltaRange && v < input[0])
      return output[0];
    let i = 0;
    if (numMixers > 1)
      for (; i < input.length - 2 && !(v < input[i + 1]); i++)
        ;
    let progressInRange = progress(input[i], input[i + 1], v);
    return mixers[i](progressInRange);
  };
  return isClamp ? (v) => interpolator(clamp(input[0], input[inputLength - 1], v)) : interpolator;
}
var init_interpolate = __esm({
  "node_modules/motion-dom/dist/es/utils/interpolate.mjs"() {
    init_es();
    init_mix();
  }
});

// node_modules/motion-dom/dist/es/animation/keyframes/offsets/default.mjs
function defaultOffset(arr) {
  let offset = [0], remaining = arr.length - 1;
  for (let i = 1; i <= remaining; i++)
    offset.push(i / remaining);
  return offset;
}
var init_default = __esm({
  "node_modules/motion-dom/dist/es/animation/keyframes/offsets/default.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/animation/keyframes/offsets/time.mjs
function convertOffsetToTimes(offset, duration) {
  return offset.map((o) => o * duration);
}
var init_time = __esm({
  "node_modules/motion-dom/dist/es/animation/keyframes/offsets/time.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/animation/generators/keyframes.mjs
function defaultEasing(values, easing) {
  return values.map(() => easing || easeInOut).splice(0, values.length - 1);
}
function keyframes(options) {
  return createKeyframes(options, mix, interpolate);
}
function createKeyframes({ duration = 300, keyframes: keyframeValues, times, ease: ease2 = "easeInOut", mixer: transitionMixer }, createMixer, interpolateValues) {
  let customMixer = typeof keyframeValues[0] == "number" ? void 0 : transitionMixer, easingFunctions = isEasingArray(ease2) ? ease2.map(easingDefinitionToFunction) : easingDefinitionToFunction(ease2) || easeInOut, state = {
    done: !1,
    value: keyframeValues[0]
  }, span2 = interpolateValues ? -1 : 0;
  if (interpolateValues && !customMixer) {
    for (let i = 1; i < keyframeValues.length; i++)
      if (keyframeValues[i] !== keyframeValues[i - 1]) {
        if (span2 >= 0) {
          span2 = -2;
          break;
        }
        span2 = i - 1;
      }
  }
  let offsets = times && times.length === keyframeValues.length ? times : defaultOffset(keyframeValues);
  if (span2 >= 0 || !interpolateValues) {
    let from = offsets[span2] * duration, to = offsets[span2 + 1] * duration, origin = keyframeValues[span2], target = keyframeValues[span2 + 1], ease3 = Array.isArray(easingFunctions) ? easingFunctions[span2] : easingFunctions, mixer = (MotionGlobalConfig.mix || createMixer)(origin, target), last2 = keyframeValues.length - 2;
    return {
      calculatedDuration: duration,
      next: (t) => (state.value = span2 && t < from ? mixer(0) : span2 < last2 && (t >= to || !duration) ? typeof target == "number" ? target : mixer(1) : mixer(ease3(t >= to || !duration ? 1 : t <= from ? 0 : (t - from) / (to - from))), state.done = t >= duration, state)
    };
  }
  let absoluteTimes = convertOffsetToTimes(offsets, duration), mapTimeToKeyframe = interpolateValues(absoluteTimes, keyframeValues, {
    ease: Array.isArray(easingFunctions) ? easingFunctions : defaultEasing(keyframeValues, easingFunctions),
    mixer: customMixer
  });
  return {
    calculatedDuration: duration,
    next: (t) => (state.value = mapTimeToKeyframe(t), state.done = t >= duration, state)
  };
}
var init_keyframes = __esm({
  "node_modules/motion-dom/dist/es/animation/generators/keyframes.mjs"() {
    init_es();
    init_interpolate();
    init_mix();
    init_default();
    init_time();
  }
});

// node_modules/motion-dom/dist/es/animation/utils/replace-transition-type.mjs
function replaceTransitionType(transition, tween) {
  let { type } = transition;
  typeof type == "string" && (transition.type = type === "tween" || type === "keyframes" ? tween : transitionTypeMap[type]);
}
var transitionTypeMap, init_replace_transition_type = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/replace-transition-type.mjs"() {
    init_inertia();
    init_spring();
    transitionTypeMap = {
      decay: inertia,
      inertia,
      spring
    };
  }
});

// node_modules/motion-dom/dist/es/animation/track.mjs
function initTrack(track, isLazy) {
  let { options } = track;
  replaceTransitionType(options, keyframes);
  let { type, repeat = 0, repeatDelay = 0, repeatType, velocity = 0 } = options, { keyframes: keyframes$1 } = options, generatorFactory = type || keyframes;
  if (isLazy && generatorFactory === keyframes && repeatType !== "mirror") {
    setDurations(track, options.duration ?? 300, repeat, repeatDelay), track.generator = void 0, track.mixKeyframes = void 0;
    return;
  }
  if (track.mixKeyframes = void 0, generatorFactory !== keyframes && typeof keyframes$1[0] != "number") {
    let mixer = options.mixer?.(keyframes$1[0], keyframes$1[1]) || mix(keyframes$1[0], keyframes$1[1]);
    track.mixKeyframes = (t) => mixer(t / 100), keyframes$1 = [0, 100];
  }
  let generator = generatorFactory(keyframes$1 === options.keyframes ? options : { ...options, keyframes: keyframes$1 });
  repeatType === "mirror" && (track.mirroredGenerator = generatorFactory({
    ...options,
    keyframes: [...keyframes$1].reverse(),
    velocity: -velocity
  })), generator.calculatedDuration === null && (generator.calculatedDuration = calcGeneratorDuration(generator)), setDurations(track, generator.calculatedDuration, repeat, repeatDelay), track.generator = generator;
}
function setDurations(track, calculatedDuration, repeat, repeatDelay) {
  track.calculatedDuration = calculatedDuration, track.resolvedDuration = calculatedDuration + repeatDelay, track.totalDuration = track.resolvedDuration * (repeat + 1) - repeatDelay;
}
function generateTrack(track, currentTime, isInDelayPhase) {
  let { generator, totalDuration, mixKeyframes, mirroredGenerator, resolvedDuration } = track, { keyframes: keyframes2, repeat, repeatType, repeatDelay } = track.options;
  if (isInDelayPhase) {
    let state2 = track.delayState || (track.delayState = {
      done: !1,
      value: void 0
    });
    return state2.value = keyframes2[0], state2;
  }
  let elapsed = currentTime, frameGenerator = generator;
  if (repeat) {
    let progress2 = Math.min(currentTime, totalDuration) / resolvedDuration, currentIteration = Math.floor(progress2), iterationProgress = progress2 % 1;
    !iterationProgress && progress2 >= 1 && (iterationProgress = 1), iterationProgress === 1 && currentIteration--, currentIteration = Math.min(currentIteration, repeat + 1), currentIteration % 2 && (repeatType === "reverse" ? (iterationProgress = 1 - iterationProgress, repeatDelay && (iterationProgress -= repeatDelay / resolvedDuration)) : repeatType === "mirror" && (frameGenerator = mirroredGenerator)), elapsed = clamp(0, 1, iterationProgress) * resolvedDuration;
  }
  let state = frameGenerator.next(elapsed);
  return mixKeyframes && (state.value = mixKeyframes(state.value)), state;
}
var init_track = __esm({
  "node_modules/motion-dom/dist/es/animation/track.mjs"() {
    init_es();
    init_mix();
    init_keyframes();
    init_calc_duration();
    init_replace_transition_type();
  }
});

// node_modules/motion-dom/dist/es/animation/utils/resolve-start-time.mjs
var MAX_START_DELAY, resolveStartTime, init_resolve_start_time = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/resolve-start-time.mjs"() {
    init_es();
    MAX_START_DELAY = 40, resolveStartTime = (startTime, now2) => now2 - startTime > MAX_START_DELAY && !MotionGlobalConfig.useManualTiming ? now2 : startTime;
  }
});

// node_modules/motion-dom/dist/es/animation/utils/notify-inspector.mjs
function baseRecord(kind, animation) {
  return {
    kind,
    animation,
    timestamp: time.now(),
    frameTimestamp: frameData.timestamp,
    frameIsProcessing: frameData.isProcessing
  };
}
function notifyAnimationStart(animation, options, transition) {
  let notify2 = globalThis.__MOTION_INSPECT__;
  if (notify2)
    try {
      notify2({
        ...baseRecord("animation-start", animation),
        options: transition ? { ...options, ...transition } : options
      });
    } catch {
    }
}
function notifyLayoutAnimationStart(animation, node) {
  let notify2 = globalThis.__MOTION_INSPECT__;
  if (notify2)
    try {
      notify2({
        ...baseRecord("layout-animation-start", animation),
        node
      });
    } catch {
    }
}
var init_notify_inspector = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/notify-inspector.mjs"() {
    init_frame_data();
    init_sync_time();
  }
});

// node_modules/motion-dom/dist/es/animation/utils/WithPromise.mjs
var WithPromise, init_WithPromise = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/WithPromise.mjs"() {
    WithPromise = class {
      constructor() {
        this.isResolved = !1;
      }
      get finished() {
        return this._finished || (this._finished = this.isResolved ? Promise.resolve() : new Promise((resolve2) => {
          this._resolve = resolve2;
        }));
      }
      /** @internal */
      updateFinished() {
        this._finished = this._resolve = void 0, this.isResolved = !1;
      }
      /** @internal */
      notifyFinished() {
        this.isResolved = !0, this._resolve?.();
      }
      /**
       * Allows the animation to be awaited.
       *
       * @deprecated Use `finished` instead.
       */
      then(onResolve, onReject) {
        return this.finished.then(onResolve, onReject);
      }
    };
  }
});

// node_modules/motion-dom/dist/es/animation/waapi/transforms/registry.mjs
var transformGroups, repaintHook, init_registry = __esm({
  "node_modules/motion-dom/dist/es/animation/waapi/transforms/registry.mjs"() {
    transformGroups = /* @__PURE__ */ new WeakMap(), repaintHook = {};
  }
});

// node_modules/motion-dom/dist/es/animation/waapi/transforms/groups.mjs
var accelerated, compositorLayers, setCompositorLayer, repaintLimit, repainted, repainting, isMany, isHeavy, isRepainting, held, interval, average, others, work, lastTime, frameEnd, workTime, busyTime, probeTime, port, endFrame, probeDelay, probe, layerLimits, touch, isTouch, isOver, isOverLimit, isBlocked, isAway, wait, calm, calmFrames, release, move, judge, holdTransforms, holdLayer, forgetLayer, nextFrame, markRepaint, init_groups = __esm({
  "node_modules/motion-dom/dist/es/animation/waapi/transforms/groups.mjs"() {
    init_registry();
    init_frame();
    init_frame_data();
    accelerated = /* @__PURE__ */ new Set(), compositorLayers = 0, setCompositorLayer = (layer, isLayer) => {
      isLayer ? accelerated.add(layer) : accelerated.delete(layer), compositorLayers = accelerated.size;
    }, repaintLimit = 6, repainted = /* @__PURE__ */ new Map(), repainting = /* @__PURE__ */ new Map(), isMany = (elements) => elements.size >= repaintLimit, isHeavy = () => isMany(repainting) || isMany(repainted), isRepainting = (element) => isMany(repainting) && repainting.has(element) || isMany(repainted) && repainted.has(element), held = /* @__PURE__ */ new Set(), interval = 1e3 / 60, average = interval, others = 0, work = 0, lastTime = 0, frameEnd = 0, workTime = 0, busyTime = 0, probeTime = 0, endFrame = () => frameEnd = performance.now(), probeDelay = 4, probe = () => {
      let now2 = performance.now();
      if (!lastTime || now2 - frameEnd > 500)
        return probeTime = 0;
      busyTime += Math.max(now2 - probeTime - probeDelay - 1, 0), probeTime = now2, setTimeout(probe, probeDelay);
    }, layerLimits = { computer: 2e3, touch: 100, max: 500 }, isTouch = () => typeof matchMedia < "u" && (touch || (touch = matchMedia("(pointer:coarse)"))).matches, isOver = (limit) => Math.max(repainting.size, repainted.size) > limit, isOverLimit = () => isOver(isTouch() ? layerLimits.touch : layerLimits.computer), isBlocked = (by) => average > interval * by && others > (isOver(layerLimits.max) && isTouch() ? isOver(layerLimits.max * 2) ? 1 / 0 : interval : Math.max(interval, work) / 4), isAway = !1, wait = 0, calm = 0, calmFrames = 30, release = (layer) => layer.schedule(!0), move = (away) => {
      isAway = away, wait = 12, calm = 0, away ? (held.forEach(release), held.clear()) : accelerated.forEach(holdLayer);
    }, judge = () => {
      let { timestamp } = frameData;
      if (lastTime && timestamp - lastTime < 500 && (average += (Math.min(timestamp - lastTime, 100) - average) * 0.1, others += (Math.max(busyTime - workTime, 0) - others) * 0.1, work += (workTime - work) * 0.1, interval = Math.max(4, Math.min(interval, average))), lastTime = timestamp, busyTime = 0, workTime = (frameEnd = performance.now()) - timestamp, !port && typeof MessageChannel < "u" && typeof requestAnimationFrame < "u") {
        let channel2 = new MessageChannel();
        port = channel2.port2, channel2.port1.onmessage = () => {
          workTime += performance.now() - frameEnd, requestAnimationFrame(endFrame);
        };
      }
      probeTime || (probeTime = frameEnd, setTimeout(probe, probeDelay)), port?.postMessage(0), !(wait && --wait) && (isAway ? isBlocked(1.1) ? calm = 0 : ++calm >= calmFrames && (calmFrames *= 2, move(!1)) : isBlocked(1.25) ? move(!0) : accelerated.forEach(holdLayer));
    }, holdTransforms = (layer) => !!(repaintHook.mark = markRepaint) && isHeavy() && !isAway && isOverLimit() && !!held.add(layer), holdLayer = (layer) => layer.isScrolling || holdTransforms(layer) && layer.demote(!0), forgetLayer = (layer) => held.delete(layer), nextFrame = () => {
      repainted = repainting, repainting = /* @__PURE__ */ new Map(), repainted.forEach((value, element) => value?.animation?.state === "running" && repainting.set(element, value)), isHeavy() && isOverLimit() ? judge() : (move(!0), isAway = !1, wait = lastTime = others = work = 0, average = interval = 1e3 / 60, calmFrames = 30), repainted.size ? frame.postRender(nextFrame) : lastTime = 0;
    }, markRepaint = (element, value) => {
      if (repainting.has(element)) {
        value && repainting.set(element, value);
        return;
      }
      repainting.size || frame.postRender(nextFrame), repainting.set(element, value);
    };
  }
});

// node_modules/motion-dom/dist/es/animation/MultiValueAnimation.mjs
function joinTrack(track) {
  anchor(track.parent, time.now());
  let group = track.group = track.composition.join(track);
  group.isJS || group.schedule(!1);
}
function finishTrack(track) {
  let { parent, group } = track;
  track.isDone || parent.numDone++, track.isDone = !0, track.notifyFinished(), track.onDone(), track.pooled && forgetLayer(track), track.plan.transition.onComplete?.(), group && !group.isFinishing && group.release(track), (track.native || group) && check(parent);
}
function endTrack(track) {
  let { options } = track;
  return getFinalKeyframe(options.keyframes, options, options.finalKeyframe, track.parent.playbackSpeed);
}
function stopTrack(track) {
  track.isStopped || (track.parent.state === "idle" || track.options.onStop?.(), track.isStopped = !0, track.resolver?.cancel(), endValue(track), removeTrack(track.parent, track));
}
function at(anim, timestamp) {
  return anim.holdTime ?? Math.round((timestamp - anim.startTime) * anim.playbackSpeed * 1e4) / 1e4;
}
function fire(anim, key) {
  for (let track of anim.tracks)
    track.isStopped || track.options[key]?.();
}
function playPooled(track, element, [timing, easing]) {
  let { name, keyframes: keyframes2, times, delay: delay2 } = track.options, frames = played = {
    [name]: keyframes2
  };
  times && (frames.offset = times), easing && (frames.easing = easing);
  let native = animateStyle(element, frames, { ...timing, delay: delay2 });
  return watch(track.native = native, track), native;
}
function syncNative(anim, native) {
  if (anim.isCancelled)
    return native.cancel();
  anim.startTime !== null && (anim.state === "paused" ? (native.pause(), native.currentTime = anim.holdTime ?? 0) : (native.startTime = anchor(anim, time.now()), anim.holdTime === null || (native.currentTime = anim.holdTime)));
}
function anchor(anim, now2) {
  return anim.startTime === anim.pendingStartTime && (anim.startTime = resolveStartTime(anim.startTime, now2)), anim.pendingStartTime = void 0, anim.startTime;
}
function natives(anim, control, all) {
  for (let track of anim.tracks) {
    let { native } = track;
    native && !track.isStopped && (all || !track.isScrolling) && control(native, track);
  }
}
function setNow(track, sample) {
  let now2 = time.now(), { state, playbackSpeed } = track.parent, current = sample(now2);
  return track.value.setWithVelocity(state === "running" && playbackSpeed ? sample(now2 - 10) : current, current, 10), current;
}
function timeOf(anim, { calculatedDuration, options }, clockTime, currentSpan = span(anim)) {
  return currentSpan ? clockTime * (calculatedDuration + (options.delay || 0)) / currentSpan : clockTime;
}
function span(anim) {
  return anim.unfollow && secondsToMilliseconds(anim.iterationDuration);
}
function release2(anim, track) {
  let native = track.native, isPseudo = track.options.pseudoElement;
  track.native = void 0, watch(native, track, !1), last?.[3] === native && (last = void 0);
  let remaining = (shares.get(native) || 1) - 1, isShared = remaining > 0;
  if (isShared && shares.set(native, remaining), isShared && native.effect.setKeyframes(native.effect.getKeyframes().map(({ [track.name]: _, ...keyframe }) => keyframe)), !track.isDone && anim.startTime !== null) {
    let current = setNow(track, (timestamp) => valueAt(track, timestamp));
    isPseudo || commit(track, current);
  }
  isPseudo || isShared || native.cancel();
}
function check(anim) {
  anim.numDone < anim.tracks.length - anim.numOut || (anim.startTime !== null && (anim.currentTime = anim.playbackSpeed < 0 ? 0 : anim.totalDuration, teardown(anim, "finished")), anim.isInterrupted || anim.notifyFinished());
}
function run(anim) {
  let { driver = frameloopDriver, startTime } = anim.options;
  anim.driver || (anim.driver = driver((timestamp) => {
    anim.tick(timestamp), anim.isOffloaded && anim.driver?.stop();
  })), fire(anim, "onPlay");
  let now2 = anim.driver.now();
  anim.state === "finished" ? (anim.updateFinished(), anim.startTime = now2 + (anim.playbackSpeed < 0 ? anim.calculatedDuration : 0)) : anim.holdTime !== null ? anim.startTime = now2 - anim.holdTime / (anim.playbackSpeed || 1) : anim.startTime || (anim.startTime = startTime ?? (anim.pendingStartTime = now2)), anim.holdTime = null, anim.state = "running", anim.driver.start();
}
function hold(anim) {
  anim.state = "paused", anim.updateTime(time.now()), anim.holdTime = anim.currentTime;
}
function regroup(anim, isSeek, isPlay) {
  for (let track of anim.tracks) {
    let { group } = track;
    !track.composition || !track.isReady || track.isStopped || track.isDone || track.scrollTimeline || (isPlay ? joinTrack(track) : group && !group.isJS && group.schedule(!1, isSeek));
  }
}
function endValue(track) {
  let { value } = track;
  value.animation === track && (value.animation = void 0);
}
function endValues(anim) {
  anim.tracks.forEach(endValue);
}
function leaveGroups(anim) {
  for (let track of anim.tracks)
    track.group?.release(track);
}
function teardown(anim, nextState = "idle") {
  anim.state = nextState, anim.driver?.stop(), anim.driver = void 0, anim.startTime = anim.holdTime = null;
}
function leave(anim, track) {
  if (track.pooled && forgetLayer(track), track.native)
    release2(anim, track);
  else if (track.isAccelerated())
    track.sync();
  else {
    let now2 = time.now();
    track.isReady && !track.isDone && anim.startTime !== null && track.value.updatedAt !== now2 && (track.value.updatedAt = now2, track.update(valueAt(track, now2)));
  }
}
function removeTrack(anim, track) {
  leave(anim, track), track.group?.release(track), track.isReady || anim.numPending--, track.isDone && (track.isDone = !1, anim.numDone--), anim.isInterrupted = !0, anim.numOut++, anim.numOut === anim.tracks.length && teardown(anim);
}
function onNativeFinish() {
  let tracks = this.tracks;
  if (watch(this), !tracks[0].options.pseudoElement) {
    for (let track of tracks) {
      let keyframe = endTrack(track);
      track.update(keyframe), commit(track, keyframe);
    }
    this.cancel();
  }
  tracks.forEach((track) => track.isStopped || finishTrack(track));
}
function watch(native, track, isOn = !0) {
  let tracks = native.tracks || [];
  for (let other of track ? [track] : tracks)
    other.pooled && setCompositorLayer(other, !!track && isOn);
  tracks = track ? tracks.filter((other) => other !== track).concat(isOn ? track : []) : [], native.tracks = tracks.length ? tracks : void 0, native.onfinish = tracks.length ? onNativeFinish : null;
}
var ValueTrack, MultiValueAnimation, last, played, poolKey, shares, valueAt, commit, init_MultiValueAnimation = __esm({
  "node_modules/motion-dom/dist/es/animation/MultiValueAnimation.mjs"() {
    init_es();
    init_sync_time();
    init_output();
    init_get_final();
    init_inertia();
    init_frame2();
    init_track();
    init_resolve_start_time();
    init_notify_inspector();
    init_WithPromise();
    init_groups();
    ValueTrack = class extends WithPromise {
      constructor(parent, options, value, plan, onDone) {
        super(), this.parent = parent, this.options = options, this.value = value, this.plan = plan, this.onDone = onDone, this.name = options.name, this.calculatedDuration = this.resolvedDuration = this.totalDuration = 0, this.stop = () => stopTrack(this);
      }
      /**
       * Set the value, and call the transition's onUpdate.
       */
      update(latest) {
        this.value.set(latest), this.plan.transition.onUpdate?.(latest);
      }
      /**
       * Keyframes are resolved: work out the generator and durations.
       */
      init() {
        this.resolver = void 0, !this.isStopped && (this.isReady = !0, this.composition && (this.canAccelerate = this.composition.canAccelerate(this.options)), initTrack(this, this.canAccelerate), this.parent.onTrackReady(this), this.composition && this.parent.state === "running" && joinTrack(this));
      }
      /**
       * Its time in ms, delay included: the shared clock's, or where a
       * native scroll timeline has it.
       */
      at(timestamp) {
        return (this.scrollTimeline && this.group?.scrollTime(this)) ?? timeOf(this.parent, this, at(this.parent, timestamp));
      }
      sampleAt(timestamp, resolved) {
        return this.sampleTime(this.at(timestamp), resolved);
      }
      /**
       * Its value at a time in ms, delay included. Past its end that's its
       * final keyframe, unless `sampled`, which reads its generator there
       * too.
       */
      sampleTime(t, resolved, sampled) {
        this.generator || initTrack(this);
        let { options, totalDuration } = this;
        return t -= options.delay || 0, !sampled && t >= totalDuration && options.type !== inertia ? getFinalKeyframe(options.keyframes, options, resolved ? void 0 : options.finalKeyframe) : generateTrack(this, Math.max(t, 0), t < 0).value;
      }
      /**
       * Whether its group runs it on the compositor.
       */
      isAccelerated() {
        let { group } = this;
        return group && !group.isJS && this.canAccelerate && !this.isDone && group.tracks.has(this);
      }
      /**
       * A `transform` moves from WAAPI to the main thread, while too many
       * elements repaint.
       */
      demote() {
        let { parent } = this;
        this.native && (release2(parent, this), this.generator || initTrack(this), parent.state === "running" && parent.driver?.start());
      }
      /**
       * And back, from where the clock has it. One that follows a timeline
       * from the main thread stays there, as WAAPI would run it on a clock.
       */
      schedule() {
        let { parent, pooled } = this;
        if (!(this.native || this.isDone || this.isStopped || parent.isStopped || parent.isCancelled || parent.unfollow || !pooled))
          try {
            let native = playPooled(this, ...pooled);
            native.playbackRate = parent.playbackSpeed, syncNative(parent, native);
          } catch {
          }
      }
      /**
       * Write where the compositor has it, and its velocity, to the value.
       */
      sync() {
        setNow(this, (timestamp) => this.sampleAt(timestamp, !0));
      }
      /**
       * What a group of animations holds for this value: the shared animation, while
       * the value plays in it.
       */
      get grouped() {
        return this.parent;
      }
      /**
       * The value now, while WAAPI plays it and doesn't set it.
       */
      liveValue() {
        return this.native && !this.isDone || this.isAccelerated() ? this.sampleAt(time.now()) : void 0;
      }
      get state() {
        return this.isDone ? "finished" : this.isStopped ? "idle" : this.parent.state;
      }
      get startTime() {
        return this.parent.startTime;
      }
      get speed() {
        return this.parent.playbackSpeed;
      }
      set speed(newSpeed) {
        this.parent.speed = newSpeed;
      }
      /**
       * Finish this value now, at its end, or played backwards, its start.
       * Inertia has no target to end at, only where it is by now.
       */
      complete() {
        this.isDone || (this.update(this.options.type === inertia ? this.sampleAt(time.now()) : endTrack(this)), finishTrack(this));
      }
    };
    MultiValueAnimation = class extends WithPromise {
      constructor(driver) {
        super(), this.state = "idle", this.playbackSpeed = 1, this.tracks = [], this.startTime = this.holdTime = null, this.calculatedDuration = this.totalDuration = this.currentTime = this.numPending = this.numDone = this.numOut = 0, this.options = { driver }, this.stop = () => this.stopAnimation();
      }
      updateTime(timestamp) {
        this.currentTime = this.holdTime ?? Math.round(timestamp - this.startTime) * this.playbackSpeed;
      }
      /**
       * Add a value. Its track joins the clock once init() is called with
       * its keyframes resolved.
       */
      add(options, value, plan, onComplete) {
        let track = new ValueTrack(this, options, value, plan, onComplete);
        return this.tracks.push(track), this.numPending++, track;
      }
      onTrackReady(track, handle = track) {
        notifyAnimationStart(handle, track.options), this.numPending--, this.js?.start();
        let { calculatedDuration, totalDuration, options } = track;
        calculatedDuration > this.calculatedDuration && (this.calculatedDuration = calculatedDuration);
        let end = totalDuration + (options.delay || 0);
        end > this.totalDuration && (this.totalDuration = end);
      }
      /**
       * Start the clock, once every value is added.
       */
      start() {
        run(this), this.options.autoplay === !1 ? hold(this) : regroup(this, !1, !0), natives(this, (native) => syncNative(this, native));
      }
      /**
       * Play a track on WAAPI, pooled with the animation's other WAAPI values:
       * the shared animation controls each one directly, with timing worked out once
       * for the plan.
       */
      pool(track, element, timing) {
        if (track.name === "transform" && !timing[0].pseudoElement && (track.pooled = [element, timing], holdTransforms(track)))
          return track.init();
        track.resolver = void 0;
        let key = poolKey(track, timing), native;
        key && last?.[0] === this && last[1] === element && last[2] === key ? (last[4][track.name] = track.options.keyframes, native = last[3], shares.set(native, (shares.get(native) || 1) + 1), native.effect.setKeyframes(last[4]), watch(track.native = native, track)) : (native = playPooled(track, element, timing), key && native.effect.setKeyframes && (last || queueMicrotask(() => last = void 0), last = [this, element, key, native, played]));
        let { duration, iterations } = timing[0];
        track.calculatedDuration = track.resolvedDuration = duration, track.totalDuration = duration * iterations, track.isReady = !0, this.onTrackReady(track), syncNative(this, native);
      }
      /**
       * Run the clock again, for values that move to the main thread.
       */
      get js() {
        return this.isOffloaded ? this.driver : void 0;
      }
      tick(timestamp) {
        if (this.startTime === null)
          return;
        anchor(this, timestamp);
        let { playbackSpeed: speed, holdTime, totalDuration, tracks } = this;
        speed && (this.startTime = Math.min(this.startTime, speed > 0 ? timestamp : timestamp - totalDuration / speed)), this.updateTime(timestamp);
        let clockTime = this.currentTime, isForwards = speed >= 0, isUnheld = holdTime === null, isFinished = this.state === "finished" && isUnheld, isRunning = this.state === "running" && isUnheld, currentSpan = span(this), numActive = this.numPending, numOff = 0, hasTime = !1;
        for (let i = 0; i < tracks.length; i++) {
          let track = tracks[i];
          if (track.isDone || track.isStopped || !track.isReady)
            continue;
          let { options } = track, delay2 = options.delay || 0, trackDuration = track.totalDuration, timeWithoutDelay = timeOf(this, track, clockTime, currentSpan) - (isForwards ? delay2 : -delay2), isInDelayPhase = isForwards ? timeWithoutDelay < 0 : timeWithoutDelay > trackDuration, t = isFinished ? trackDuration : Math.max(timeWithoutDelay, 0);
          if (hasTime || (hasTime = !0, this.currentTime = t), track.native || !isFinished && !this.isCancelling && track.isAccelerated()) {
            numActive++, numOff++;
            continue;
          }
          if (isInDelayPhase && !isFinished && track.value.get?.() === options.keyframes[0] && !track.plan.transition.onUpdate && !track.value.passiveEffect) {
            numActive++;
            continue;
          }
          track.generator || initTrack(track);
          let state = generateTrack(track, t, isInDelayPhase), { value } = state, done = !isInDelayPhase && (isForwards ? track.calculatedDuration < 1 / 0 ? t >= trackDuration : state.done : t <= 0), isTrackFinished = isFinished || isRunning && done;
          isTrackFinished && options.type !== inertia && (value = endTrack(track)), track.update(value), isTrackFinished ? finishTrack(track) : numActive++;
        }
        this.numOut && (this.tracks = tracks.filter((track) => !track.isStopped), this.numOut = 0), this.isOffloaded = numActive > 0 && numActive === numOff, !numActive && (isRunning || isFinished) && this.finish();
      }
      finish() {
        teardown(this, "finished"), check(this);
      }
      stopAnimation() {
        for (let track of this.tracks)
          track.isStopped || leave(this, track);
        this.isStopped = !0, endValues(this), this.state !== "idle" && (teardown(this), fire(this, "onStop")), leaveGroups(this);
      }
    };
    poolKey = ({ name, plan, options: { delay: delay2, times, keyframes: keyframes2 } }, [timing, easing]) => name !== "transform" && name !== "opacity" || timing.pseudoElement || easing || times ? "" : [
      timing.duration,
      timing.easing,
      timing.iterations,
      timing.direction,
      delay2,
      /**
       * Keyframe counts that differ would be spaced by the
       * browser over both, and a scroll timeline flattens the
       * easing of only some values.
       */
      keyframes2.length,
      plan.base.allowFlatten
    ] + "", shares = /* @__PURE__ */ new WeakMap();
    valueAt = (track, timestamp) => track.sampleTime(track.at(timestamp), !1, !0);
    commit = (track, value) => {
      let element = track.value.owner.current;
      element && setStyle(element, track.name, value);
    };
  }
});

// node_modules/motion-dom/dist/es/utils/supports/flags.mjs
var supportsFlags, init_flags = __esm({
  "node_modules/motion-dom/dist/es/utils/supports/flags.mjs"() {
    supportsFlags = {};
  }
});

// node_modules/motion-dom/dist/es/utils/supports/memo.mjs
function memoSupports(callback, supportsFlag) {
  let memoized = memo(callback);
  return () => supportsFlags[supportsFlag] ?? memoized();
}
var init_memo2 = __esm({
  "node_modules/motion-dom/dist/es/utils/supports/memo.mjs"() {
    init_es();
    init_flags();
  }
});

// node_modules/motion-dom/dist/es/render/dom/parse-transform.mjs
function defaultTransformValue(name) {
  return name.includes("scale") ? 1 : 0;
}
function parseValueFromTransform(transform, name) {
  if (!transform || transform === "none")
    return defaultTransformValue(name);
  let match = transform.match(/^matrix(3d)?\(([-\d.e\s,]+)\)$/u);
  if (!match)
    return defaultTransformValue(name);
  let valueParser = (match[1] ? matrix3dParsers : matrix2dParsers)[name], values = match[2].split(",").map((v) => parseFloat(v));
  return typeof valueParser == "function" ? valueParser(values) : values[valueParser];
}
function batchTransformReads(read2) {
  isBatching = !0;
  try {
    read2();
  } finally {
    isBatching = !1, lastInstance = lastTransform = void 0;
  }
}
var radToDeg, rotate, matrix2dParsers, rebaseAngle, rotateZ, scaleX, scaleY, matrix3dParsers, isBatching, lastInstance, lastTransform, readTransformValue, init_parse_transform = __esm({
  "node_modules/motion-dom/dist/es/render/dom/parse-transform.mjs"() {
    radToDeg = (rad) => rad * 180 / Math.PI, rotate = (v) => {
      let angle = radToDeg(Math.atan2(v[1], v[0]));
      return rebaseAngle(angle);
    }, matrix2dParsers = {
      x: 4,
      y: 5,
      translateX: 4,
      translateY: 5,
      scaleX: 0,
      scaleY: 3,
      scaleZ: () => 1,
      scale: (v) => (Math.abs(v[0]) + Math.abs(v[3])) / 2,
      rotate,
      rotateZ: rotate,
      skewX: (v) => radToDeg(Math.atan(v[1])),
      skewY: (v) => radToDeg(Math.atan(v[2])),
      skew: (v) => (Math.abs(v[1]) + Math.abs(v[2])) / 2
    }, rebaseAngle = (angle) => (angle = angle % 360, angle < 0 && (angle += 360), angle), rotateZ = rotate, scaleX = (v) => Math.hypot(v[0], v[1]), scaleY = (v) => Math.hypot(v[4], v[5]), matrix3dParsers = {
      x: 12,
      y: 13,
      z: 14,
      translateX: 12,
      translateY: 13,
      translateZ: 14,
      scaleX,
      scaleY,
      scaleZ: (v) => Math.hypot(v[8], v[9], v[10]),
      scale: (v) => (scaleX(v) + scaleY(v)) / 2,
      rotateX: (v) => rebaseAngle(radToDeg(Math.atan2(v[6], v[5]))),
      rotateY: (v) => rebaseAngle(radToDeg(Math.atan2(-v[2], v[0]))),
      rotateZ,
      rotate: rotateZ,
      skewX: (v) => radToDeg(Math.atan(v[4])),
      skewY: (v) => radToDeg(Math.atan(v[1])),
      skew: (v) => (Math.abs(v[1]) + Math.abs(v[4])) / 2
    };
    isBatching = !1;
    readTransformValue = (instance, name) => ((!isBatching || instance !== lastInstance) && (lastInstance = instance, lastTransform = getComputedStyle(instance).transform || "none"), parseValueFromTransform(lastTransform, name));
  }
});

// node_modules/motion-dom/dist/es/value/types/complex/filter.mjs
function applyDefaultFilter(v) {
  let [name, value] = v.slice(0, -1).split("(");
  if (name === "drop-shadow")
    return v;
  let [number2] = value.match(floatRegex) || [];
  if (!number2)
    return v;
  let unit = value.replace(number2, ""), defaultValue = maxDefaults.has(name) ? 1 : 0;
  return number2 !== value && (defaultValue *= 100), name + "(" + defaultValue + unit + ")";
}
var maxDefaults, functionRegex, filter, init_filter = __esm({
  "node_modules/motion-dom/dist/es/value/types/complex/filter.mjs"() {
    init_complex();
    init_float_regex();
    maxDefaults = /* @__PURE__ */ new Set([
      "brightness",
      "contrast",
      "saturate",
      "opacity"
    ]);
    functionRegex = /\b([a-z-]*)\(.*?\)/gu, filter = /* @__PURE__ */ Object.assign({}, complex, {
      getAnimatableNone: (v) => {
        let functions = v.match(functionRegex);
        return functions ? functions.map(applyDefaultFilter).join(" ") : v;
      }
    });
  }
});

// node_modules/motion-dom/dist/es/value/types/complex/mask.mjs
var mask, init_mask = __esm({
  "node_modules/motion-dom/dist/es/value/types/complex/mask.mjs"() {
    init_complex();
    mask = /* @__PURE__ */ Object.assign({}, complex, {
      getAnimatableNone: (v) => {
        let parsed = complex.parse(v);
        return complex.createTransformer(v)(parsed.map((v2) => typeof v2 == "number" ? 0 : typeof v2 == "object" ? { ...v2, alpha: 1 } : v2));
      }
    });
  }
});

// node_modules/motion-dom/dist/es/value/types/utils/animatable-none.mjs
function getAnimatableNone2(key, value) {
  return key === lastKey && value === lastValue || (lastNone = (key === "filter" || key === "WebkitFilter" ? filter : key === "mask" || key === "WebkitMask" ? mask : complex).getAnimatableNone(value), lastKey = key, lastValue = value), lastNone;
}
var lastKey, lastValue, lastNone, init_animatable_none = __esm({
  "node_modules/motion-dom/dist/es/value/types/utils/animatable-none.mjs"() {
    init_complex();
    init_filter();
    init_mask();
  }
});

// node_modules/motion-dom/dist/es/animation/keyframes/utils/fill-wildcards.mjs
function fillWildcards(keyframes2) {
  for (let i = 1; i < keyframes2.length; i++)
    keyframes2[i] ?? (keyframes2[i] = keyframes2[i - 1]);
}
var init_fill_wildcards = __esm({
  "node_modules/motion-dom/dist/es/animation/keyframes/utils/fill-wildcards.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/render/utils/keys-transform.mjs
var transformPropOrder, transformProps, init_keys_transform = __esm({
  "node_modules/motion-dom/dist/es/render/utils/keys-transform.mjs"() {
    transformPropOrder = [
      "transformPerspective",
      "x",
      "y",
      "z",
      "translateX",
      "translateY",
      "translateZ",
      "scale",
      "scaleX",
      "scaleY",
      "scaleZ",
      "rotate",
      "rotateX",
      "rotateY",
      "rotateZ",
      "skew",
      "skewX",
      "skewY"
    ], transformProps = /* @__PURE__ */ new Set([...transformPropOrder, "pathRotation"]);
  }
});

// node_modules/motion-dom/dist/es/animation/keyframes/utils/unit-conversion.mjs
function removeNonTranslationalTransform(visualElement) {
  let removedTransforms = [];
  return nonTranslationalTransformKeys.forEach((key) => {
    let value = visualElement.getValue(key);
    if (value !== void 0) {
      let current = value.get(), reset = defaultTransformValue(key);
      if (current === reset)
        return;
      removedTransforms.push([key, current]), value.set(reset);
    }
  }), removedTransforms;
}
function measureDimension(computed, measureBox, axis, paddingStart, paddingEnd, boxSizing) {
  let px2 = parseFloat(computed);
  if (!isNaN(px2))
    return px2;
  let { min, max } = measureBox()[axis], size = max - min;
  return boxSizing === "border-box" ? size : size - parseFloat(paddingStart) - parseFloat(paddingEnd);
}
var isNumOrPxType, transformKeys, nonTranslationalTransformKeys, boxDependentValues, transformX, transformY, positionalValues, init_unit_conversion = __esm({
  "node_modules/motion-dom/dist/es/animation/keyframes/utils/unit-conversion.mjs"() {
    init_parse_transform();
    init_keys_transform();
    init_numbers();
    init_units();
    isNumOrPxType = (v) => v === number || v === px, transformKeys = /* @__PURE__ */ new Set(["x", "y", "z"]), nonTranslationalTransformKeys = /* @__PURE__ */ transformPropOrder.filter((key) => !transformKeys.has(key));
    boxDependentValues = /* @__PURE__ */ new Set(["bottom", "right"]);
    transformX = ({ transform }) => parseValueFromTransform(transform, "x"), transformY = ({ transform }) => parseValueFromTransform(transform, "y"), positionalValues = {
      // Dimensions
      width: ({ width, paddingLeft = "0", paddingRight = "0", boxSizing }, measureBox) => measureDimension(width, measureBox, "x", paddingLeft, paddingRight, boxSizing),
      height: ({ height, paddingTop = "0", paddingBottom = "0", boxSizing }, measureBox) => measureDimension(height, measureBox, "y", paddingTop, paddingBottom, boxSizing),
      top: ({ top }) => parseFloat(top),
      left: ({ left }) => parseFloat(left),
      bottom: ({ top }, measureBox) => {
        let { y } = measureBox();
        return parseFloat(top) + (y.max - y.min);
      },
      right: ({ left }, measureBox) => {
        let { x } = measureBox();
        return parseFloat(left) + (x.max - x.min);
      },
      // Transform, including translate longform names
      x: transformX,
      y: transformY,
      translateX: transformX,
      translateY: transformY
    };
  }
});

// node_modules/motion-dom/dist/es/animation/keyframes/KeyframesResolver.mjs
function measureAllKeyframes() {
  if (anyNeedsMeasurement) {
    let resolversToMeasure = [], elementsToMeasure = /* @__PURE__ */ new Set(), elementsToUntransform = /* @__PURE__ */ new Set();
    toResolve.forEach((resolver) => {
      resolver.needsMeasurement && (resolversToMeasure.push(resolver), elementsToMeasure.add(resolver.element), boxDependentValues.has(resolver.name) && elementsToUntransform.add(resolver.element));
    });
    let transformsToRestore = /* @__PURE__ */ new Map();
    elementsToUntransform.forEach((element) => {
      let removedTransforms = removeNonTranslationalTransform(element);
      removedTransforms.length && (transformsToRestore.set(element, removedTransforms), element.render());
    }), resolversToMeasure.forEach((resolver) => resolver.measureInitialState()), elementsToMeasure.forEach((element) => {
      element.render();
      let restore = transformsToRestore.get(element);
      restore && restore.forEach(([key, value]) => {
        element.getValue(key)?.set(value);
      });
    }), resolversToMeasure.forEach((resolver) => resolver.measureEndState()), resolversToMeasure.forEach((resolver) => {
      resolver.suspendedScrollY !== void 0 && window.scrollTo(0, resolver.suspendedScrollY);
    });
  }
  anyNeedsMeasurement = !1, isScheduled = !1, toResolve.forEach((resolver) => resolver.complete(isForced)), toResolve.clear();
}
function readAllKeyframes() {
  batchTransformReads(() => toResolve.forEach((resolver) => {
    resolver.readKeyframes(), resolver.needsMeasurement && (anyNeedsMeasurement = !0);
  }));
}
function readOrigin(value, name, target) {
  if (typeof value == "string") {
    if (isNumericalString(value) || isZeroValueString(value))
      return parseFloat(value);
    if (!complex.test(value) && complex.test(target))
      return getAnimatableNone2(name, target);
  }
  return value ?? void 0;
}
function setOrigin(motionValue2, origin, element, name) {
  motionValue2.setCurrent(origin), name && element?.latestValues && (element.latestValues[name] = origin);
}
var toResolve, isScheduled, anyNeedsMeasurement, isForced, KeyframeResolver, init_KeyframesResolver = __esm({
  "node_modules/motion-dom/dist/es/animation/keyframes/KeyframesResolver.mjs"() {
    init_es();
    init_parse_transform();
    init_complex();
    init_animatable_none();
    init_fill_wildcards();
    init_unit_conversion();
    init_frame();
    toResolve = /* @__PURE__ */ new Set(), isScheduled = !1, anyNeedsMeasurement = !1, isForced = !1;
    KeyframeResolver = class {
      constructor(unresolvedKeyframes, onComplete, name, motionValue2, element, isAsync = !1) {
        this.state = "pending", this.needsMeasurement = !1, this.unresolvedKeyframes = [...unresolvedKeyframes], this.onComplete = onComplete, this.name = name, this.motionValue = motionValue2, this.element = element, this.isAsync = isAsync;
      }
      scheduleResolve() {
        this.state = "scheduled", this.isAsync ? (toResolve.add(this), isScheduled || (isScheduled = !0, frame.read(readAllKeyframes), frame.resolveKeyframes(measureAllKeyframes))) : (this.readKeyframes(), this.complete());
      }
      readKeyframes() {
        let { unresolvedKeyframes, name, element, motionValue: motionValue2 } = this;
        if (unresolvedKeyframes[0] === null) {
          let currentValue = motionValue2?.get(), finalKeyframe = unresolvedKeyframes[unresolvedKeyframes.length - 1];
          if (currentValue !== void 0)
            unresolvedKeyframes[0] = currentValue;
          else if (element && name) {
            let valueAsRead = readOrigin(element.readValue(name, finalKeyframe), name, finalKeyframe);
            valueAsRead !== void 0 && (unresolvedKeyframes[0] = valueAsRead);
          }
          if (unresolvedKeyframes[0] === void 0 && (unresolvedKeyframes[0] = finalKeyframe), motionValue2 && currentValue === void 0) {
            let origin = unresolvedKeyframes[0];
            unresolvedKeyframes.some((keyframe) => keyframe !== null && keyframe !== origin) ? setOrigin(motionValue2, origin, element, name) : motionValue2.set(origin);
          }
        }
        fillWildcards(unresolvedKeyframes);
      }
      measureInitialState() {
      }
      measureEndState() {
      }
      complete(isForcedComplete = !1) {
        this.state = "complete", this.onComplete(this.unresolvedKeyframes, this.finalKeyframe, isForcedComplete), toResolve.delete(this);
      }
      cancel() {
        this.state === "scheduled" && (toResolve.delete(this), this.state = "pending");
      }
      resume() {
        this.state === "pending" && this.scheduleResolve();
      }
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/utils/get-as-type.mjs
var getValueAsType, init_get_as_type = __esm({
  "node_modules/motion-dom/dist/es/value/types/utils/get-as-type.mjs"() {
    getValueAsType = (value, type) => type && typeof value == "number" ? type.transform(value) : value;
  }
});

// node_modules/motion-dom/dist/es/value/types/int.mjs
var int, init_int = __esm({
  "node_modules/motion-dom/dist/es/value/types/int.mjs"() {
    int = {
      test: (v) => typeof v == "number",
      parse: parseFloat,
      transform: Math.round
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/maps/transform.mjs
var transformValueTypes, init_transform = __esm({
  "node_modules/motion-dom/dist/es/value/types/maps/transform.mjs"() {
    init_numbers();
    init_units();
    transformValueTypes = {
      rotate: degrees,
      /**
       * Internal channel for `transition.path` orientToPath. Composed onto
       * `rotate` at the transform-build sites so the user's `rotate` is
       * never read or overwritten. Not part of `transformPropOrder`.
       */
      pathRotation: degrees,
      rotateX: degrees,
      rotateY: degrees,
      rotateZ: degrees,
      scale,
      scaleX: scale,
      scaleY: scale,
      scaleZ: scale,
      skew: degrees,
      skewX: degrees,
      skewY: degrees,
      distance: px,
      translateX: px,
      translateY: px,
      translateZ: px,
      x: px,
      y: px,
      z: px,
      perspective: px,
      transformPerspective: px,
      opacity: alpha,
      originX: progressPercentage,
      originY: progressPercentage,
      originZ: px
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/maps/number.mjs
var numberValueTypes, init_number2 = __esm({
  "node_modules/motion-dom/dist/es/value/types/maps/number.mjs"() {
    init_int();
    init_numbers();
    init_units();
    init_transform();
    numberValueTypes = /* @__PURE__ */ Object.assign({
      // Border props
      borderWidth: px,
      borderTopWidth: px,
      borderRightWidth: px,
      borderBottomWidth: px,
      borderLeftWidth: px,
      borderRadius: px,
      borderTopLeftRadius: px,
      borderTopRightRadius: px,
      borderBottomRightRadius: px,
      borderBottomLeftRadius: px,
      // Positioning props
      width: px,
      maxWidth: px,
      height: px,
      maxHeight: px,
      top: px,
      right: px,
      bottom: px,
      left: px,
      inset: px,
      insetBlock: px,
      insetBlockStart: px,
      insetBlockEnd: px,
      insetInline: px,
      insetInlineStart: px,
      insetInlineEnd: px,
      // Spacing props
      padding: px,
      paddingTop: px,
      paddingRight: px,
      paddingBottom: px,
      paddingLeft: px,
      paddingBlock: px,
      paddingBlockStart: px,
      paddingBlockEnd: px,
      paddingInline: px,
      paddingInlineStart: px,
      paddingInlineEnd: px,
      margin: px,
      marginTop: px,
      marginRight: px,
      marginBottom: px,
      marginLeft: px,
      marginBlock: px,
      marginBlockStart: px,
      marginBlockEnd: px,
      marginInline: px,
      marginInlineStart: px,
      marginInlineEnd: px,
      // Typography
      fontSize: px,
      // Misc
      backgroundPositionX: px,
      backgroundPositionY: px
    }, transformValueTypes, {
      zIndex: int,
      // SVG
      fillOpacity: alpha,
      strokeOpacity: alpha,
      numOctaves: int
    });
  }
});

// node_modules/motion-dom/dist/es/render/html/utils/build-transform.mjs
function buildTransform(latestValues, transform, transformTemplate, keys = transformPropOrder) {
  let transformString = "";
  for (let i = 0; i < keys.length; i++) {
    let key = keys[i], value = latestValues[key];
    if (value === void 0)
      continue;
    let valueAsType = transformTemplate && (transform[key] = getValueAsType(value, numberValueTypes[key]));
    isDefaultTransform(key, value) || (transformString += (transformString && " ") + transformFunction(key, value, valueAsType || void 0));
  }
  let pathRotation = latestValues.pathRotation;
  return pathRotation && (transformString += (transformString && " ") + transformFunction("rotate", pathRotation)), transformTemplate ? transformTemplate(transform, transformString) : transformString || "none";
}
var translateAlias, openers, transformFunction, isDefaultTransform, init_build_transform = __esm({
  "node_modules/motion-dom/dist/es/render/html/utils/build-transform.mjs"() {
    init_get_as_type();
    init_number2();
    init_transform();
    init_keys_transform();
    translateAlias = {
      x: "translateX",
      y: "translateY",
      z: "translateZ",
      transformPerspective: "perspective"
    }, openers = {}, transformFunction = (key, value, valueAsType = getValueAsType(value, transformValueTypes[key])) => (openers[key] || (openers[key] = (translateAlias[key] || key) + "(")) + valueAsType + ")", isDefaultTransform = (key, value) => (typeof value == "number" ? value : parseFloat(value)) === (key.startsWith("scale") ? 1 : 0);
  }
});

// node_modules/motion-dom/dist/es/animation/waapi/easing/cubic-bezier.mjs
var cubicBezierAsString, init_cubic_bezier2 = __esm({
  "node_modules/motion-dom/dist/es/animation/waapi/easing/cubic-bezier.mjs"() {
    cubicBezierAsString = ([a, b, c, d]) => `cubic-bezier(${a}, ${b}, ${c}, ${d})`;
  }
});

// node_modules/motion-dom/dist/es/animation/waapi/easing/supported.mjs
var supportedWaapiEasing, init_supported = __esm({
  "node_modules/motion-dom/dist/es/animation/waapi/easing/supported.mjs"() {
    init_cubic_bezier2();
    supportedWaapiEasing = {
      linear: "linear",
      ease: "ease",
      easeIn: "ease-in",
      easeOut: "ease-out",
      easeInOut: "ease-in-out",
      circIn: /* @__PURE__ */ cubicBezierAsString([0, 0.65, 0.55, 1]),
      circOut: /* @__PURE__ */ cubicBezierAsString([0.55, 0, 1, 0.45]),
      backIn: /* @__PURE__ */ cubicBezierAsString([0.31, 0.01, 0.66, -0.59]),
      backOut: /* @__PURE__ */ cubicBezierAsString([0.33, 1.53, 0.69, 0.99])
    };
  }
});

// node_modules/motion-dom/dist/es/animation/waapi/utils/accelerated-values.mjs
var acceleratedValues, init_accelerated_values = __esm({
  "node_modules/motion-dom/dist/es/animation/waapi/utils/accelerated-values.mjs"() {
    acceleratedValues = /* @__PURE__ */ new Set([
      "opacity",
      "clipPath",
      "filter",
      "transform"
    ]);
  }
});

// node_modules/motion-dom/dist/es/animation/waapi/utils/is-browser-color.mjs
var browserColorFunctions, hasBrowserOnlyColors, init_is_browser_color = __esm({
  "node_modules/motion-dom/dist/es/animation/waapi/utils/is-browser-color.mjs"() {
    browserColorFunctions = /^(?:oklch|oklab|lab|lch|color|color-mix|light-dark)\(/, hasBrowserOnlyColors = (keyframes2) => keyframes2.some((keyframe) => typeof keyframe == "string" && browserColorFunctions.test(keyframe));
  }
});

// node_modules/motion-dom/dist/es/animation/waapi/utils/needs-mixer.mjs
var needsMixer, init_needs_mixer = __esm({
  "node_modules/motion-dom/dist/es/animation/waapi/utils/needs-mixer.mjs"() {
    needsMixer = ({ mixer, keyframes: keyframes2 }) => mixer && typeof keyframes2[0] != "number" && keyframes2.some((keyframe, i) => i && mixer(keyframes2[i - 1], keyframe));
  }
});

// node_modules/motion-dom/dist/es/animation/waapi/supports/waapi.mjs
function canAccelerateOptions(options, checkTransformTemplate) {
  let { onUpdate, transformTemplate } = options.motionValue.owner.getProps();
  return !onUpdate && !options.hasOnUpdate && (!checkTransformTemplate || !transformTemplate) && options.type !== "inertia" && !needsMixer(options);
}
function supportsBrowserAnimation(options) {
  let { motionValue: motionValue2, name, repeatDelay, repeatType, damping, keyframes: keyframes2 } = options, isAccelerated = !!(name && acceleratedValues.has(name));
  if (!isAccelerated && !(name && colorProperties.has(name)))
    return !1;
  let subject = motionValue2?.owner?.current;
  return !(subject instanceof HTMLElement) && !(subject instanceof SVGElement) ? !1 : supportsWaapi() && /**
   * Force WAAPI for color properties with browser-only color formats
   * (oklch, oklab, lab, lch, etc.) that the JS animation path can't parse.
   */
  (isAccelerated || hasBrowserOnlyColors(keyframes2)) && !repeatDelay && repeatType !== "mirror" && damping !== 0 && canAccelerateOptions(options, name === "transform");
}
var colorProperties, supportsWaapi, init_waapi = __esm({
  "node_modules/motion-dom/dist/es/animation/waapi/supports/waapi.mjs"() {
    init_es();
    init_accelerated_values();
    init_is_browser_color();
    init_needs_mixer();
    colorProperties = /* @__PURE__ */ new Set([
      "color",
      "backgroundColor",
      "outlineColor",
      "fill",
      "stroke",
      "borderColor",
      "borderTopColor",
      "borderRightColor",
      "borderBottomColor",
      "borderLeftColor"
    ]), supportsWaapi = () => !MotionGlobalConfig.useManualTiming && Object.hasOwnProperty.call(Element.prototype, "animate");
  }
});

// node_modules/motion-dom/dist/es/utils/supports/linear-easing.mjs
var supportsLinearEasing, init_linear_easing = __esm({
  "node_modules/motion-dom/dist/es/utils/supports/linear-easing.mjs"() {
    init_memo2();
    supportsLinearEasing = /* @__PURE__ */ memoSupports(() => {
      try {
        document.createElement("div").animate({ opacity: 0 }, { easing: "linear(0, 1)" });
      } catch {
        return !1;
      }
      return !0;
    }, "linearEasing");
  }
});

// node_modules/motion-dom/dist/es/animation/waapi/transforms/TransformAnimation.mjs
function canAccelerateTransform(options) {
  let owner = getOwner(options);
  return (
    /**
     * A literal transform, or pathRotation, replaces or adds to the
     * transform we'd build. styleEffect builds its own as "none".
     */
    (read(owner, "transform") || "none") === "none" && !read(owner, "pathRotation") && /**
     * Layout animations write transform every frame.
     */
    !owner.projection?.isProjecting() && /**
     * onUpdate, transformTemplate, inertia and custom mixers stay on
     * the main thread. Mixer is asked last, as it's user code.
     */
    canAccelerateOptions(options, !0)
  );
}
function nativeOf(track, isScroll) {
  let { startTime, calculatedDuration, resolvedDuration, totalDuration, options } = track, { speed } = track, { keyframes: keyframes$1, repeat, repeatType, repeatDelay, type, delay: delay2 } = options, samples = clamp(2, maxSamples, Math.ceil(calculatedDuration / 10)), { ease: ease2, times } = options, offsets = times || defaultOffset(keyframes$1), easings;
  if (!(resolvedDuration < 1 / 0) || !speed || repeatType === "mirror" || isScroll && repeat || offsets.length !== keyframes$1.length || offsets[0] || offsets[offsets.length - 1] !== 1 || offsets.some((o, i) => i && o <= offsets[i - 1]))
    return;
  if (type === keyframes)
    ease2 ?? (ease2 = "easeInOut"), easings = offsets.slice(1).map((_, i) => easingAsString(isEasingArray(ease2) ? ease2[i] || "linear" : ease2, samples));
  else {
    let from = parseFloat(keyframes$1[0]), range = parseFloat(keyframes$1[1]) - from;
    if (!(Math.abs(range) > 0))
      return;
    offsets = [0, 1], easings = [
      generateLinearEasing((p) => (parseFloat(track.sampleTime(delay2 + p * calculatedDuration, !0)) - from) / range, samples + 1, 1)
    ];
  }
  let values = keyframes$1, start = startTime + delay2 / speed, duration = repeat ? resolvedDuration : totalDuration, iterations = repeat + 1, isReversed = repeatType === "reverse", prepend = () => {
    offsets.unshift(0), values = [values[0], ...values], easings.unshift("linear");
  };
  if (isScroll) {
    if (delay2) {
      let share = totalDuration / (delay2 + totalDuration);
      offsets = offsets.map((o) => 1 - share + o * share), prepend();
    }
    start = duration = 0, iterations = speed = 1;
  } else if (repeat && repeatDelay) {
    let share = calculatedDuration / resolvedDuration, lead = isReversed ? (1 - share) / 2 : 0;
    offsets = [...offsets.map((o) => lead + o * share), 1], values = [...values, values[values.length - 1]], easings.push("linear"), isReversed && (prepend(), start -= lead * resolvedDuration / speed), iterations -= 1 - share - lead;
  }
  return [
    start,
    duration,
    iterations,
    /**
     * Over a scroll timeline nothing repeats, as checked above.
     */
    repeat && isReversed ? "alternate" : "normal",
    speed,
    offsets,
    values,
    easings
  ];
}
function joinGroup(track) {
  let owner = getOwner(track.options), group = getGroup(owner.current) || createGroup(owner);
  return group.tracks.add(track), group;
}
function createGroup(owner) {
  let element = owner.current, tracks = /* @__PURE__ */ new Set(), statics = {}, keys = [], extras = [], committed = /* @__PURE__ */ new Set(), built = /* @__PURE__ */ new Map(), wakeTimer, wake = () => schedule(!0), sleep = (delay2) => {
    clearTimeout(wakeTimer), delay2 === void 0 || (wakeTimer = setTimeout(wake, delay2));
  }, buildAt, native, scrollAnimation, nativeStart = 0, nativeLength = 0, needsBuild = !1, isScheduled2 = !1, cancelEnd, isComposed = !1, isEndOnly = !1, isStale = !1, isEnded = !1, hasChurned = !1, lastChurn = -1 / 0, has = (key) => {
    for (let track of tracks)
      if (track.name === key)
        return !0;
  }, commit2 = () => {
    let values = {}, hasTransform2;
    for (let key of transformPropOrder) {
      let value = read(owner, key);
      value !== void 0 && (hasTransform2 = values[key] = value);
    }
    committed.forEach((key) => {
      let value = read(owner, key);
      value !== void 0 && setStyle(element, key, value);
    }), hasTransform2 !== void 0 && setStyle(element, "transform", buildTransform(values, {}));
  }, stop = (shouldCommit = !0) => {
    shouldCommit && commit2(), clearTimeout(wakeTimer), cancelEnd?.(), buildAt = void 0, native && (native.onfinish = native.oncancel = null, native.cancel(), native = scrollAnimation = void 0, group.isScrolling = !1, setCompositorLayer(group, !1));
  }, readStatics = (now2) => {
    let byKey = {};
    statics = {}, extras = [];
    for (let track of tracks) {
      let { name } = track;
      byKey[name] = track, transformProps.has(name) || (extras.push(name), committed.add(name), isHeld(track) && (statics[name] = track.sampleAt(now2)));
    }
    return keys = transformPropOrder.filter((key) => {
      let track = byKey[key];
      if (track && !isHeld(track))
        return !0;
      let value = statics[key] = track ? track.sampleAt(now2) : read(owner, key);
      return value !== void 0 && !isDefaultTransform(key, value);
    }), byKey;
  }, listsFor = () => {
    let props = keys.length ? { transform: [] } : {};
    for (let key of extras)
      props[key] = [];
    return props;
  }, create = (keyframes2, options) => {
    let animation = createStyleAnimation(element, keyframes2, options);
    return animation.oncancel = () => native === animation && demote(), native || setCompositorLayer(group, !0), native = animation;
  }, compose = (byKey, isScroll) => {
    let natives2 = {}, shared, isSpread = !1, offsets = [], all = keys.concat(extras), curves = {};
    for (let key of all) {
      let track = byKey[key];
      if (!track || isHeld(track))
        continue;
      let keyframes2 = nativeOf(track, isScroll);
      if (!keyframes2)
        return;
      natives2[key] = keyframes2;
      let { curve } = track.options;
      curve && !(curves[curve]?.[1] >= keyframes2[1]) && (curves[curve] = keyframes2);
    }
    for (let key in natives2) {
      let keyframes2 = natives2[key], longest = curves[byKey[key].options.curve];
      if (longest && (keyframes2[1] = longest[1], keyframes2[7] = longest[7]), shared) {
        if (keyframes2[2] !== shared[2] || keyframes2[3] !== shared[3] || keyframes2[4] !== shared[4])
          return;
        isSpread || (isSpread = Math.abs(keyframes2[0] - shared[0]) > 1 || Math.abs(keyframes2[1] - shared[1]) > 1);
      }
      shared || (shared = keyframes2);
    }
    if (!shared)
      return null;
    let { 0: start, 1: length, 2: iterations, 3: direction, 4: speed } = shared, list = Object.values(natives2);
    if (isSpread) {
      if (iterations !== 1 || !(speed > 0))
        return;
      start = Math.min(...list.map((keyframes2) => keyframes2[0])), length = Math.max(...list.map(([from, duration]) => (from - start) * speed + duration));
      let end2 = start;
      for (let [from, duration] of [...list].sort((a, b) => a[0] - b[0])) {
        if (from > end2 + 1)
          return;
        end2 = Math.max(end2, from + duration / speed);
      }
      for (let keyframes2 of list) {
        let lead = (keyframes2[0] - start) * speed;
        keyframes2[5] = keyframes2[5].map((offset) => (lead + offset * keyframes2[1]) / length);
      }
    }
    for (let keyframes2 of list)
      for (let offset of keyframes2[5])
        offsets.includes(offset) || offsets.push(offset);
    if (offsets.sort(byTime), list.every((keyframes2) => keyframes2[5].length === offsets.length)) {
      let easing2 = [], props2 = listsFor(), fits = !0;
      for (let i = 0; i < offsets.length; i++) {
        let values = {}, ease2;
        for (let key of all) {
          let keyframes2 = natives2[key], value = keyframes2 ? keyframes2[6][i] : statics[key];
          keyframes2 && value !== keyframes2[6][i + 1] && (ease2 && ease2 !== keyframes2[7][i] && (fits = !1), ease2 = keyframes2[7][i]), props2[key] ? props2[key].push(value) : values[key] = value;
        }
        props2.transform?.push(toTransform(values)), i < offsets.length - 1 && easing2.push(ease2 || "linear");
      }
      if (fits)
        return [
          start,
          length,
          iterations,
          direction,
          speed,
          offsets,
          props2,
          easing2
        ];
    }
    let canSample = iterations === 1 && !isScroll, timeAt = (offset) => start + offset * length / speed, indexAt = (kfOffsets, offset) => {
      let last2 = kfOffsets.length - 1, index = kfOffsets.indexOf(offset);
      return index >= 0 || offset > kfOffsets[last2] ? index >= 0 ? index : last2 : kfOffsets.findIndex((o) => o > offset) - 1;
    }, isMovingAt = (kfValues, index) => index >= 0 && index < kfValues.length - 1 && kfValues[index] !== kfValues[index + 1], eases = offsets.slice(1).map((end2, i) => {
      let ease2 = "linear", found, isExact = !0;
      for (let key in natives2) {
        let { 5: kfOffsets, 6: kfValues, 7: kfEases } = natives2[key], index = indexAt(kfOffsets, offsets[i]);
        if (!isMovingAt(kfValues, index))
          continue;
        let own = kfEases[index];
        ((kfOffsets[index] !== offsets[i] || kfOffsets[index + 1] !== end2) && (isScroll || own !== "linear") || found && found !== own) && (isExact = !1), ease2 = found = own;
      }
      if (isExact)
        return ease2;
    }), unfitLength = 0;
    if (eases.forEach((ease2, i) => ease2 === void 0 && (unfitLength += offsets[i + 1] - offsets[i])), unfitLength && !canSample)
      return;
    let step = Math.max(2 * sampleStep * speed / length, 2 * unfitLength / maxSamples), keyframeOffsets = [], easing = [], props = listsFor(), add = (offset, i, isSample) => {
      let values = {};
      for (let key of all) {
        let value = statics[key];
        if (natives2[key]) {
          let { 5: kfOffsets, 6: kfValues } = natives2[key], index = indexAt(kfOffsets, offsets[i]);
          if (value = kfValues[Math.max(index, 0)], isMovingAt(kfValues, index) && (isSample || kfOffsets[index] !== offset)) {
            let own = value;
            if (value = byKey[key].sampleAt(timeAt(offset)), typeof value != typeof own)
              return !0;
          }
        }
        props[key] ? props[key].push(value) : values[key] = value;
      }
      props.transform?.push(toTransform(values)), keyframeOffsets.push(offset);
    };
    for (let i = 0; i < offsets.length; i++) {
      if (add(offsets[i], i))
        return;
      if (i < eases.length) {
        let ease2 = eases[i];
        if (ease2 === void 0) {
          for (let o = offsets[i] + step; o < offsets[i + 1] - step / 2; o += step)
            if (easing.push("linear"), add(o, i, !0))
              return;
        }
        easing.push(ease2 || "linear");
      }
    }
    return isComposed = isSpread, [
      start,
      length,
      iterations,
      direction,
      speed,
      keyframeOffsets,
      props,
      easing
    ];
  }, composeShared = (byKey, now2) => {
    let inputs = [now2, keys + "", extras + ""];
    for (let key of keys.concat(extras)) {
      let track = byKey[key];
      if (track && !isHeld(track)) {
        let { delay: delay2, velocity, times, keyframes: keyframes2 } = track.options;
        inputs.push(track.plan, track.startTime, track.speed, delay2, velocity, times + "", keyframes2.length, ...keyframes2);
      } else
        inputs.push(statics[key]);
    }
    let composed;
    if (lastComposed && isSameList(lastComposed[0], inputs))
      [, composed, isComposed] = lastComposed;
    else {
      if (composed = compose(byKey), !composed)
        return composed;
      lastComposed || frame.postRender(() => lastComposed = void 0), lastComposed = [inputs, composed, isComposed];
    }
    let copy = [...composed];
    return copy[6] = { ...composed[6] }, copy;
  }, sample = (byKey, now2) => {
    let end2 = 1 / 0, times = [], moving = [];
    for (let track of tracks) {
      if (track.speed < 0)
        return;
      isHeld(track) || (moving.push(track), end2 = Math.min(end2, endTime(track)));
    }
    if (!(end2 < 1 / 0))
      return;
    let duration = end2 - now2, step = Math.max(sampleStep, duration / maxSamples);
    for (let t = now2; t < end2; t += step)
      times.push(t);
    times.push(end2);
    for (let track of moving) {
      let { startTime, speed, resolvedDuration, options } = track, { delay: delay2, repeat, repeatType } = options;
      if (!repeat || repeatType !== "loop")
        continue;
      let start = startTime + delay2 / speed, cycle = resolvedDuration / speed;
      for (let t = start + cycle * Math.ceil((now2 - start) / cycle); t < end2; t += cycle)
        t > now2 && times.push(t, t + 0.01);
    }
    times.sort(byTime);
    let at2 = (key, t) => {
      let track = byKey[key];
      return track && !isHeld(track) ? track.sampleAt(t) : statics[key];
    }, props = listsFor();
    for (let t of times) {
      let values = {};
      for (let key of keys)
        values[key] = at2(key, t);
      props.transform?.push(toTransform(values));
      for (let key of extras)
        props[key].push(at2(key, t));
    }
    return [
      now2,
      duration,
      1,
      "normal",
      1,
      times.map((t) => (t - now2) / duration),
      props
    ];
  }, animate = (now2) => {
    isStale = !1, built.clear();
    for (let track of tracks)
      built.set(track, [track.at(now2), track.speed, isHeld(track)]);
    let byKey = readStatics(now2);
    isComposed = !1;
    let composed = composeShared(byKey, now2);
    if (composed === void 0 && (composed = sample(byKey, now2)), stop(!1), composed === null)
      return commit2(), !0;
    if (!composed)
      return;
    let [start, duration, iterations, direction, speed, offsets, props, easing] = composed, endDelay = 0;
    if (iterations === 1 && speed > 0) {
      let lists = Object.values(props), row = (i) => lists.map((list) => list[i]) + "", first = 0, last2 = offsets.length - 1;
      for (; first < last2 && row(first + 1) === row(first); )
        first++;
      for (; last2 > first && row(last2 - 1) === row(last2); )
        last2--;
      if (first < last2) {
        let from = offsets[first], span2 = offsets[last2] - from;
        start += from * duration / speed, endDelay = (1 - offsets[last2]) * duration, duration *= span2, offsets = offsets.slice(first, last2 + 1).map((offset) => (offset - from) / span2);
        for (let key in props)
          props[key] = props[key].slice(first, last2 + 1);
        easing && (easing = easing.slice(first, last2));
        let wait2 = Math.floor((start - buildAhead) / buildAhead) * buildAhead - now2;
        if (wait2 > 0)
          return tracks.forEach((track) => track.sync()), sleep(buildAt = wait2), !0;
      }
    }
    let keyframes2 = null, hasHeld = !1;
    for (let key in props) {
      let values = props[key];
      values.some((v) => v !== values[0]) ? (keyframes2 || (keyframes2 = {}))[key] = values : hasHeld = !0;
    }
    hasHeld && commit2(), keyframes2 && offsets.length > 2 && (keyframes2.offset = offsets, easing?.some((e) => e !== "linear") && (keyframes2.easing = easing)), nativeStart = start - now2, nativeLength = duration * iterations + endDelay;
    let animation = create(keyframes2, {
      duration,
      iterations,
      direction,
      endDelay,
      easing: offsets.length > 2 ? "linear" : easing?.[0] || "linear",
      fill: "both"
    });
    return speed !== 1 && (animation.playbackRate = speed), animation.startTime = time.now() + nativeStart, iterations < 1 / 0 && (animation.onfinish = wake), !0;
  }, buildScroll = (timeline) => {
    built.clear();
    let composed = compose(readStatics(time.now()), !0);
    if (stop(!1), !composed)
      return composed === null ? commit2() : demote(!0);
    let props = composed[6];
    props.offset = composed[5], props.easing = composed[7];
    let animation = create(props, { duration: 1e3, fill: "both" });
    animation.timeline = timeline.timeline, timeline.onAttach ? timeline.onAttach(animation) : animation.play(), scrollAnimation = animation, group.isScrolling = !0, forgetLayer(group);
  }, end = () => tracks.size ? !1 : (isEnded = !0, forgetLayer(group), getGroup(element) === group && transformGroups.delete(element), group.isJS || stop(), !0), build = () => {
    let now2 = time.now();
    if (group.isJS || (group.isFinishing = !0, tracks.forEach((track) => {
      if (track.state !== "running" || track.scrollTimeline)
        return;
      let { speed } = track;
      (speed > 0 ? endTime(track) <= now2 + 1 : speed < 0 && track.at(now2) <= 1) && (track.complete(), statics[track.name] = read(owner, track.name), built.has(track) || (needsBuild = !0));
    }), group.isFinishing = !1), isScheduled2 = !1, isEnded || (tracks.forEach((track) => hasEnded(track) && tracks.delete(track)), end()))
      return;
    let timeline = !1;
    for (let track of tracks) {
      let { scrollTimeline } = track;
      if (!track.canAccelerate || timeline !== !1 && scrollTimeline !== timeline)
        return demote(!0);
      timeline = scrollTimeline;
    }
    if (!timeline && holdTransforms(group))
      return demote(!0);
    group.isJS && (group.isJS = !1, needsBuild = !0);
    let shouldBuild = needsBuild, churned = hasChurned, endOnly = isEndOnly && native;
    if (needsBuild = hasChurned = isEndOnly = !1, timeline)
      return buildScroll(timeline);
    if (isStale || (isStale = !!endOnly), !endOnly && (shouldBuild || isStale || !groupSupport.retime?.(tracks, built, native, buildAt, nativeStart, nativeLength, sleep, now2, churned))) {
      if (churned) {
        if (now2 - lastChurn < churnWindow)
          return demote();
        lastChurn = now2;
      }
      if (!animate(now2))
        return demote(!0);
    } else if (buildAt !== void 0 && !churned)
      return;
    arm(now2), tracks.forEach((track) => isHeld(track) && track.sync());
  }, arm = (now2) => {
    if (cancelEnd?.(), !native || !isComposed)
      return;
    let next = 1 / 0, last2 = 0;
    for (let track of tracks) {
      if (isHeld(track) || track.speed <= 0)
        continue;
      let end2 = endTime(track);
      end2 > now2 + 1 && (next = Math.min(next, end2)), last2 = Math.max(last2, end2);
    }
    next < last2 - 1 && (cancelEnd = after(next, now2, () => {
      let wasScheduled = isScheduled2;
      schedule(!1), isEndOnly = !wasScheduled;
    }));
  }, schedule = (build_, isChurn) => {
    isEnded || (isEndOnly = !1, needsBuild || (needsBuild = build_), hasChurned || (hasChurned = !!isChurn), isScheduled2 || (isScheduled2 = !0, frameData.isProcessing ? frame.render(build, !1, !0) : buildSoon(build)));
  }, demote = (canReturn) => {
    if (!(group.isJS || isEnded))
      return tracks.forEach((track) => {
        track.isAccelerated() && track.sync(), canReturn || (track.canAccelerate = !1);
      }), group.isJS = !0, built.clear(), stop(), tracks.forEach((track) => hasEnded(track) || track.parent.js?.start()), tracks.forEach((track) => track.scrollTimeline && track.observe()), !0;
  }, group = {
    tracks,
    isJS: !1,
    isFinishing: !1,
    schedule,
    demote,
    scrollTime(track) {
      let progress2 = !group.isJS && scrollAnimation?.effect?.getComputedTiming().progress;
      return typeof progress2 == "number" ? progress2 * track.iterationDuration * 1e3 : void 0;
    },
    /**
     * End the group now, rather than when it next builds, so the
     * element's transform is the caller's again as soon as its last
     * animation is stopped.
     */
    release(track) {
      hasEnded(track) && tracks.delete(track), end() || schedule(!0);
    },
    /**
     * An outside write. Rebuild once, but if it keeps happening, move
     * to the main thread.
     */
    check() {
      if (!group.isJS) {
        for (let key in statics)
          if (read(owner, key) !== statics[key] && !has(key))
            return schedule(!0, !0);
      }
    }
  };
  return transformGroups.set(element, group), group;
}
var groupSupport, maxSamples, timers, after, sampleStep, churnWindow, traced, trace, easingAsString, byTime, getOwner, getGroup, hasEnded, isHeld, endTime, read, toTransform, composition, getTransformComposition, lastComposed, isSameList, builds, buildAhead, buildSoon, init_TransformAnimation = __esm({
  "node_modules/motion-dom/dist/es/animation/waapi/transforms/TransformAnimation.mjs"() {
    init_es();
    init_frame();
    init_frame_data();
    init_sync_time();
    init_build_transform();
    init_keys_transform();
    init_keyframes();
    init_default();
    init_cubic_bezier2();
    init_supported();
    init_waapi();
    init_output();
    init_accelerated_values();
    init_linear();
    init_linear_easing();
    init_groups();
    init_registry();
    groupSupport = {}, maxSamples = 50, timers = /* @__PURE__ */ new Map(), after = (at2, now2, callback) => {
      at2 = Math.ceil(at2);
      let due = timers.get(at2);
      if (!due) {
        let callbacks = due = /* @__PURE__ */ new Set();
        timers.set(at2, due), setTimeout(() => {
          timers.delete(at2), callbacks.forEach((callback2) => callback2());
        }, at2 - now2);
      }
      return due.add(callback), () => due.delete(callback);
    }, sampleStep = 16, churnWindow = 100, traced = /* @__PURE__ */ new WeakMap(), trace = (ease2, samples) => {
      let last2 = traced.get(ease2);
      return last2?.[0] !== samples && traced.set(ease2, last2 = [samples, generateLinearEasing(ease2, samples + 1, 1)]), last2[1];
    }, easingAsString = (ease2, samples) => {
      if (isBezierDefinition(ease2))
        return cubicBezierAsString(ease2);
      let native = typeof ease2 == "string" && supportedWaapiEasing[ease2];
      return native && native[0] !== "c" ? native : trace(easingDefinitionToFunction(ease2), samples);
    }, byTime = (a, b) => a - b, getOwner = (options) => options.motionValue.owner, getGroup = (element) => transformGroups.get(element), hasEnded = ({ state }) => state === "idle" || state === "finished", isHeld = (track) => !track.scrollTimeline && (track.parent.holdTime !== null || !track.speed), endTime = (track) => track.startTime + ((track.options.delay || 0) + track.totalDuration) / track.speed, read = (owner, key) => {
      let value = owner.getValue(key);
      return value ? value.get() : owner.latestValues?.[key];
    }, toTransform = (values) => {
      let transform = "";
      for (let key in values)
        transform += transformFunction(key, values[key]) + " ";
      return transform || "none";
    }, composition = { canAccelerate: canAccelerateTransform, join: joinGroup }, getTransformComposition = (name, motionValue2, composes) => (name !== "pathRotation" && transformProps.has(name) || composes && name !== "transform" && acceleratedValues.has(name)) && motionValue2.owner?.current instanceof HTMLElement && supportsWaapi() && supportsLinearEasing() ? composition : void 0;
    isSameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]), buildAhead = 100, buildSoon = (build) => {
      builds || queueMicrotask(() => {
        let queue = builds;
        builds = void 0, queue.forEach((build2) => build2());
      }), (builds || (builds = [])).push(build);
    };
  }
});

// node_modules/motion-dom/dist/es/animation/waapi/easing/map-easing.mjs
function mapEasingToNativeEasing(easing, duration) {
  if (easing)
    return typeof easing == "function" ? supportsLinearEasing() ? generateLinearEasing(easing, duration) : "ease-out" : isBezierDefinition(easing) ? cubicBezierAsString(easing) : Array.isArray(easing) ? easing.map((segmentEasing) => mapEasingToNativeEasing(segmentEasing, duration) || supportedWaapiEasing.easeOut) : supportedWaapiEasing[easing];
}
var init_map_easing = __esm({
  "node_modules/motion-dom/dist/es/animation/waapi/easing/map-easing.mjs"() {
    init_es();
    init_linear_easing();
    init_linear();
    init_cubic_bezier2();
    init_supported();
  }
});

// node_modules/motion-dom/dist/es/animation/generators/utils/is-generator.mjs
function isGenerator(type) {
  return typeof type == "function" && "applyToOptions" in type;
}
var init_is_generator = __esm({
  "node_modules/motion-dom/dist/es/animation/generators/utils/is-generator.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/animation/utils/calc-child-stagger.mjs
function calcChildStagger(children, child, delayChildren, staggerChildren = 0, staggerDirection = 1, order) {
  let isFunction = typeof delayChildren == "function";
  if (!isFunction && !staggerChildren)
    return 0;
  let index = (order || getChildOrder(children)).indexOf(child), numChildren = children.size;
  return isFunction ? delayChildren(index, numChildren) : staggerDirection === 1 ? index * staggerChildren : (numChildren - 1 - index) * staggerChildren;
}
var getChildOrder, init_calc_child_stagger = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/calc-child-stagger.mjs"() {
    getChildOrder = (children) => Array.from(children).sort((a, b) => a.sortNodePosition(b));
  }
});

// node_modules/motion-dom/dist/es/value/index.mjs
function motionValue(init, options) {
  return new MotionValue(init, options);
}
var MAX_VELOCITY_DELTA, isFloat, collectMotionValues, MotionValue, init_value = __esm({
  "node_modules/motion-dom/dist/es/value/index.mjs"() {
    init_es();
    init_sync_time();
    init_frame();
    MAX_VELOCITY_DELTA = 30, isFloat = (value) => !isNaN(parseFloat(value)), collectMotionValues = {
      current: void 0
    }, MotionValue = class {
      /**
       * @param init - The initiating value
       * @param config - Optional configuration options
       *
       * -  `transformer`: A function to transform incoming values with.
       */
      constructor(init, options = {}) {
        this.canTrackVelocity = null, this.hasAnimated = !1, this.setCurrent(init), this.owner = options.owner;
      }
      setCurrent(current) {
        this.current = current, this.updatedAt = time.now(), this.canTrackVelocity === null && current !== void 0 && (this.canTrackVelocity = isFloat(this.current));
      }
      setPrevFrameValue(prevFrameValue = this.current) {
        this.prevFrameValue = prevFrameValue, this.prevUpdatedAt = this.updatedAt;
      }
      /**
       * Adds a function that will be notified when the `MotionValue` is updated.
       *
       * It returns a function that, when called, will cancel the subscription.
       *
       * When calling `onChange` inside a React component, it should be wrapped with the
       * `useEffect` hook. As it returns an unsubscribe function, this should be returned
       * from the `useEffect` function to ensure you don't add duplicate subscribers..
       *
       * ```jsx
       * export const MyComponent = () => {
       *   const x = useMotionValue(0)
       *   const y = useMotionValue(0)
       *   const opacity = useMotionValue(1)
       *
       *   useEffect(() => {
       *     function updateOpacity() {
       *       const maxXY = Math.max(x.get(), y.get())
       *       const newOpacity = transform(maxXY, [0, 100], [1, 0])
       *       opacity.set(newOpacity)
       *     }
       *
       *     const unsubscribeX = x.on("change", updateOpacity)
       *     const unsubscribeY = y.on("change", updateOpacity)
       *
       *     return () => {
       *       unsubscribeX()
       *       unsubscribeY()
       *     }
       *   }, [])
       *
       *   return <motion.div style={{ x }} />
       * }
       * ```
       *
       * @param subscriber - A function that receives the latest value.
       * @returns A function that, when called, will cancel this subscription.
       *
       * @deprecated
       */
      onChange(subscription) {
        return this.on("change", subscription);
      }
      on(eventName, callback) {
        var _a;
        return eventName === "change" ? (this.addChangeSubscriber(callback), () => this.removeChangeSubscriber(callback)) : ((_a = this.events || (this.events = {}))[eventName] || (_a[eventName] = new SubscriptionManager())).add(callback);
      }
      /**
       * on("change"), without making a function to unsubscribe, for
       * subscribers that unsubscribe with removeChangeSubscriber().
       */
      addChangeSubscriber(callback) {
        var _a;
        if (!this.events?.change && !this.changeSubscriber)
          this.changeSubscriber = callback;
        else {
          let change = (_a = this.events || (this.events = {})).change || (_a.change = new SubscriptionManager());
          this.changeSubscriber && (change.add(this.changeSubscriber), this.changeSubscriber = void 0), change.add(callback);
        }
      }
      removeChangeSubscriber(callback) {
        this.changeSubscriber === callback ? this.changeSubscriber = void 0 : this.events?.change?.remove(callback), this.stopIfUnobserved();
      }
      /**
       * If we have no more change listeners by the start
       * of the next frame, stop active animations.
       */
      stopIfUnobserved() {
        frame.read(() => {
          !this.changeSubscriber && !this.events?.change?.getSize() && this.stop();
        });
      }
      clearListeners() {
        this.changeSubscriber = void 0;
        for (let eventManagers in this.events)
          this.events[eventManagers].clear();
      }
      /**
       * Attaches a passive effect to the `MotionValue`.
       */
      attach(passiveEffect, stopPassiveEffect) {
        this.passiveEffect = passiveEffect, this.stopPassiveEffect = stopPassiveEffect;
      }
      /**
       * Sets the state of the `MotionValue`.
       *
       * @remarks
       *
       * ```jsx
       * const x = useMotionValue(0)
       * x.set(10)
       * ```
       *
       * @param latest - Latest value to set.
       * @param render - Whether to notify render subscribers. Defaults to `true`
       *
       * @public
       */
      set(v) {
        this.passiveEffect ? this.passiveEffect(v, this.boundUpdateAndNotify || (this.boundUpdateAndNotify = (v2) => this.updateAndNotify(v2))) : this.updateAndNotify(v);
      }
      setWithVelocity(prev, current, delta) {
        this.set(current), this.prev = void 0, this.prevFrameValue = prev, this.prevUpdatedAt = this.updatedAt - delta;
      }
      /**
       * Set the state of the `MotionValue`, stopping any active animations,
       * effects, and resets velocity to `0`.
       */
      jump(v, endAnimation = !0) {
        endAnimation && (this.updatedAt = time.now(), this.stop()), this.updateAndNotify(v), this.prev = v, this.prevUpdatedAt = this.prevFrameValue = void 0, this.stopPassiveEffect?.();
      }
      dirty() {
        let { current, changeSubscriber } = this;
        changeSubscriber ? changeSubscriber(current) : this.events?.change?.notify(current);
      }
      addDependent(dependent) {
        (this.dependents || (this.dependents = /* @__PURE__ */ new Set())).add(dependent);
      }
      removeDependent(dependent) {
        this.dependents?.delete(dependent);
      }
      updateAndNotify(v) {
        let currentTime = time.now(), prev = this.prev = this.current;
        if (this.updatedAt !== currentTime && (this.prevFrameValue = prev, this.prevUpdatedAt = this.updatedAt), this.current = v, this.updatedAt = currentTime, this.canTrackVelocity === null && v !== void 0 && (this.canTrackVelocity = isFloat(v)), v !== prev && (this.dirty(), this.dependents))
          for (let dependent of this.dependents)
            dependent.dirty();
      }
      /**
       * Returns the latest state of `MotionValue`
       *
       * @returns - The latest state of `MotionValue`
       *
       * @public
       */
      get() {
        collectMotionValues.current?.push(this);
        let sampled = this.animation?.liveValue?.();
        return sampled === void 0 ? this.current : sampled;
      }
      /**
       * The value as last set. Unlike get(), this doesn't read an animation
       * running on the compositor, which renders the value itself.
       */
      getCurrent() {
        return this.current;
      }
      /**
       * @public
       */
      getPrevious() {
        return this.prev;
      }
      /**
       * Returns the latest velocity of `MotionValue`
       *
       * @returns - The latest velocity of `MotionValue`. Returns `0` if the state is non-numerical.
       *
       * @public
       */
      getVelocity() {
        let currentTime = time.now();
        if (!this.canTrackVelocity || this.prevFrameValue === void 0 || currentTime - this.updatedAt > MAX_VELOCITY_DELTA)
          return 0;
        let delta = Math.min(this.updatedAt - this.prevUpdatedAt, MAX_VELOCITY_DELTA), { current, prevFrameValue } = this;
        return velocityPerSecond(typeof current == "number" && typeof prevFrameValue == "number" ? current - prevFrameValue : parseFloat(current) - parseFloat(prevFrameValue), delta);
      }
      /**
       * Registers a new animation to control this `MotionValue`. Only one
       * animation can drive a `MotionValue` at one time.
       *
       * ```jsx
       * value.start()
       * ```
       *
       * @param animation - A function that starts the provided animation
       */
      start(startAnimation) {
        return new Promise((resolve2) => this.run(startAnimation, resolve2));
      }
      /**
       * As start(), without making a promise, for animations started
       * internally, which complete through their own controls.
       */
      run(startAnimation, onComplete) {
        this.stop(), this.hasAnimated = !0;
        let isComplete = !1, animation;
        animation = startAnimation(() => {
          isComplete = !0, this.events?.animationComplete?.notify(), this.animation === animation && (this.animation = void 0), onComplete?.();
        }), isComplete || (this.animation = animation), this.events?.animationStart?.notify();
      }
      /**
       * Stop the currently active animation.
       *
       * @public
       */
      stop() {
        this.animation && (this.animation.stop(), this.events?.animationCancel?.notify()), this.animation = void 0;
      }
      /**
       * Returns `true` if this value is currently animating.
       *
       * @public
       */
      isAnimating() {
        return !!this.animation;
      }
      /**
       * Destroy and clean up subscribers to this `MotionValue`.
       *
       * The `MotionValue` hooks like `useMotionValue` and `useTransform` automatically
       * handle the lifecycle of the returned `MotionValue`, so this method is only necessary if you've manually
       * created a `MotionValue` via the `motionValue` function.
       *
       * @public
       */
      destroy() {
        this.dependents?.clear(), this.events?.destroy?.notify(), this.clearListeners(), this.stop(), this.stopPassiveEffect?.();
      }
    };
  }
});

// node_modules/motion-dom/dist/es/animation/utils/is-animatable.mjs
var isAnimatable, init_is_animatable = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/is-animatable.mjs"() {
    init_complex();
    isAnimatable = (value, name) => name === "zIndex" ? !1 : !!(typeof value == "number" || Array.isArray(value) || typeof value == "string" && // It's animatable if we have a string
    (complex.test(value) || value === "0") && // And it contains numbers and/or colors
    !value.startsWith("url("));
  }
});

// node_modules/motion-dom/dist/es/animation/utils/can-animate.mjs
function hasKeyframesChanged(keyframes2) {
  let current = keyframes2[0];
  if (keyframes2.length === 1)
    return !0;
  for (let i = 0; i < keyframes2.length; i++)
    if (keyframes2[i] !== current)
      return !0;
}
function canAnimate(keyframes2, name, type, velocity) {
  let originKeyframe = keyframes2[0];
  if (originKeyframe === null)
    return !1;
  if (name === "display" || name === "visibility")
    return !0;
  let targetKeyframe = keyframes2[keyframes2.length - 1], isOriginAnimatable = isAnimatable(originKeyframe, name), isTargetAnimatable = isAnimatable(targetKeyframe, name);
  return !isOriginAnimatable || !isTargetAnimatable ? !1 : hasKeyframesChanged(keyframes2) || (type === "spring" || isGenerator(type)) && velocity;
}
var init_can_animate = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/can-animate.mjs"() {
    init_is_generator();
    init_is_animatable();
  }
});

// node_modules/motion-dom/dist/es/animation/utils/default-transitions.mjs
var underDampedSpring, criticallyDampedSpring, keyframesTransition, ease, getDefaultTransition, init_default_transitions = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/default-transitions.mjs"() {
    init_keys_transform();
    underDampedSpring = {
      type: "spring",
      stiffness: 500,
      damping: 25,
      restSpeed: 10
    }, criticallyDampedSpring = (target) => ({
      type: "spring",
      stiffness: 550,
      damping: target === 0 ? 2 * Math.sqrt(550) : 30,
      restSpeed: 10
    }), keyframesTransition = {
      type: "keyframes",
      duration: 0.8
    }, ease = {
      type: "keyframes",
      ease: [0.25, 0.1, 0.35, 1],
      duration: 0.3
    }, getDefaultTransition = (valueKey, { keyframes: keyframes2 }) => keyframes2.length > 2 ? keyframesTransition : transformProps.has(valueKey) ? valueKey.startsWith("scale") ? criticallyDampedSpring(keyframes2[1]) : underDampedSpring : ease;
  }
});

// node_modules/motion-dom/dist/es/animation/utils/resolve-transition.mjs
function resolveTransition(transition, parentTransition) {
  if (transition?.inherit && parentTransition) {
    let { inherit: _, ...rest } = transition;
    return { ...parentTransition, ...rest };
  }
  return transition;
}
var init_resolve_transition = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/resolve-transition.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/animation/utils/get-value-transition.mjs
function getValueTransition(transition, key) {
  let valueTransition = transition?.[key] ?? transition?.default ?? transition;
  return valueTransition !== transition ? resolveTransition(valueTransition, transition) : valueTransition;
}
var init_get_value_transition = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/get-value-transition.mjs"() {
    init_resolve_transition();
  }
});

// node_modules/motion-dom/dist/es/animation/utils/is-transition-defined.mjs
function isTransitionDefined(transition) {
  for (let key in transition)
    if (!orchestrationKeys.has(key))
      return !0;
  return !1;
}
var orchestrationKeys, init_is_transition_defined = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/is-transition-defined.mjs"() {
    orchestrationKeys = /* @__PURE__ */ new Set([
      "when",
      "delay",
      "delayChildren",
      "staggerChildren",
      "staggerDirection",
      "repeat",
      "repeatType",
      "repeatDelay",
      "from",
      "elapsed",
      "out",
      "mixer"
    ]);
  }
});

// node_modules/motion-dom/dist/es/animation/utils/make-animation-instant.mjs
function makeAnimationInstant(options) {
  options.duration = 0, options.type = "keyframes";
}
var init_make_animation_instant = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/make-animation-instant.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/animation/utils/resolved-options.mjs
function fillAnimationDefaults(options) {
  options.autoplay ?? (options.autoplay = !0), options.delay ?? (options.delay = 0), options.type ?? (options.type = "keyframes"), options.repeat ?? (options.repeat = 0), options.repeatDelay ?? (options.repeatDelay = 0), options.repeatType ?? (options.repeatType = "loop");
}
var init_resolved_options = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/resolved-options.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/animation/animate/multi-value.mjs
function isSameTransition(a, b) {
  if (a === b)
    return !0;
  let n = 0;
  for (let key in a) {
    if (key !== "delay" && key !== "times" && !isSame(a[key], b[key]))
      return !1;
    n++;
  }
  for (let _ in b)
    n--;
  return n === 0;
}
function makePlan(name, transition, keyframes2, element) {
  let base = {
    ease: "easeOut",
    ...transition,
    name,
    element,
    hasOnUpdate: !!transition.onUpdate
  };
  base.onUpdate = base.onComplete = base.velocity = void 0, isTransitionDefined(transition) || Object.assign(base, getDefaultTransition(name, { keyframes: keyframes2 })), base.duration && (base.duration = secondsToMilliseconds(base.duration)), base.repeatDelay && (base.repeatDelay = secondsToMilliseconds(base.repeatDelay));
  let isInstant = base.type === !1 || base.duration === 0 && !base.repeatDelay, isSkipped = !!(MotionGlobalConfig.instantAnimations || MotionGlobalConfig.skipAnimations || element?.shouldSkipAnimations || transition.skipAnimations);
  return (isInstant || isSkipped) && makeAnimationInstant(base), base.allowFlatten = !transition.type && !transition.ease, fillAnimationDefaults(base), {
    transition,
    base,
    isInstant,
    isSkipped,
    isLong: keyframes2.length > 2,
    target: keyframes2[1]
  };
}
function planEase(plan) {
  if (!("ease" in plan)) {
    let { ease: ease2 } = plan.base;
    plan.ease = isEasingArray(ease2) ? ease2 : easingDefinitionToFunction(ease2);
  }
  return plan.ease;
}
function getPlan(ref, name, transition, keyframes2, element) {
  let plans = ref.plans || (ref.plans = {}), plan = plans[name];
  return (!plan || !isSameTransition(plan.transition, transition) || plan.isLong !== keyframes2.length > 2 || plan.target !== keyframes2[1] && (plan.target === 0 || keyframes2[1] === 0) || plan.base.element?.shouldSkipAnimations !== element?.shouldSkipAnimations) && (plan = plans[name] = makePlan(name, transition, keyframes2, element)), plan;
}
function waapiTiming(options, ease2) {
  let { type, repeat = 0, repeatType, pseudoElement } = options, { duration = 300 } = options;
  if (isGenerator(type))
    supportsLinearEasing() && ({ duration, ease: ease2 } = type.applyToOptions({ ...options }));
  else if (type !== keyframes)
    return !1;
  let easing = mapEasingToNativeEasing(ease2 === "anticipate" || ease2 === "backInOut" || ease2 === "circInOut" ? easingDefinitionToFunction(ease2) : ease2, duration), isArray = Array.isArray(easing);
  return [
    {
      duration,
      easing: isArray ? "linear" : easing,
      fill: "both",
      iterations: repeat + 1,
      direction: repeatType === "reverse" ? "alternate" : "normal",
      pseudoElement
    },
    isArray ? easing : void 0
  ];
}
function resolveNow(target, value) {
  let keyframes2 = [...target];
  if (keyframes2[0] === null) {
    let current = value.get();
    keyframes2[0] = current ?? keyframes2[keyframes2.length - 1], current === void 0 && value.set(keyframes2[0]);
  }
  return fillWildcards(keyframes2), keyframes2;
}
function shareSpring(options, springs) {
  let { keyframes: keyframes$1 } = options, distance = Math.abs(parseFloat(keyframes$1[1]) - parseFloat(keyframes$1[0])) || 100, curve = [
    options.stiffness,
    options.damping,
    options.mass,
    options.duration,
    options.bounce,
    options.visualDuration,
    options.restDelta,
    options.restSpeed
  ] + "", id3 = curve + distance;
  if (!springs[id3]) {
    let easing = createGeneratorEasing(options, distance, spring);
    springs[id3] = {
      ease: easing.ease,
      duration: secondsToMilliseconds(easing.duration),
      type: keyframes,
      curve
    };
  }
  Object.assign(options, springs[id3]);
}
function resolve(track, parent, value, element, springs) {
  let { options } = track, onResolved = (keyframes$1, finalKeyframe) => {
    let { name, type, velocity, delay: delay2 } = options, canAnimateValue = canAnimate(keyframes$1, name, type, velocity);
    if (canAnimateValue || ((MotionGlobalConfig.instantAnimations || !delay2) && track.update(getFinalKeyframe(keyframes$1, options, finalKeyframe)), keyframes$1[0] = keyframes$1[keyframes$1.length - 1], makeAnimationInstant(options), options.repeat = 0), options.finalKeyframe = finalKeyframe, options.keyframes = keyframes$1, springs && canAnimateValue && shareSpring(options, springs), canAnimateValue && !track.composition && supportsBrowserAnimation(options)) {
      replaceTransitionType(options, keyframes);
      let { plan } = track, timing = options.type === keyframes ? plan.waapi ?? (plan.waapi = waapiTiming(options, plan.base.ease)) : waapiTiming(options, plan.base.ease);
      if (track.isStopped || parent.isStopped)
        return;
      if (timing)
        try {
          return parent.pool(track, value.owner.current, timing);
        } catch {
        }
    }
    track.init();
  }, KeyframeResolver$1 = element && (element.KeyframeResolver || KeyframeResolver);
  if (KeyframeResolver$1) {
    let resolver = new KeyframeResolver$1(options.keyframes, onResolved, options.name, value, element);
    track.resolver = resolver, resolver.scheduleResolve();
  } else
    onResolved(resolveNow(options.keyframes, value));
}
var isSame, startValueAnimation, init_multi_value = __esm({
  "node_modules/motion-dom/dist/es/animation/animate/multi-value.mjs"() {
    init_es();
    init_MultiValueAnimation();
    init_get_final();
    init_KeyframesResolver();
    init_fill_wildcards();
    init_can_animate();
    init_default_transitions();
    init_get_value_transition();
    init_is_transition_defined();
    init_make_animation_instant();
    init_resolved_options();
    init_waapi();
    init_linear_easing();
    init_is_generator();
    init_replace_transition_type();
    init_map_easing();
    init_keyframes();
    init_spring();
    init_create_generator_easing();
    init_frame();
    isSame = (a, b) => a === b || Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
    startValueAnimation = (shared, name, value, target, transition = {}, getComposition, element, composes, isHandoff) => (onComplete) => {
      let ref = shared || {}, valueTransition = getValueTransition(transition, name) || {}, keyframes2 = Array.isArray(target) ? target : [null, target], plan = getPlan(ref, name, valueTransition, keyframes2, element), { base } = plan, delay2 = plan.isSkipped ? 0 : -((transition.elapsed || 0) - secondsToMilliseconds(valueTransition.delay || transition.delay || 0));
      if (base.from !== void 0 && (keyframes2[0] = base.from), (plan.isSkipped || plan.isInstant && !delay2) && !isHandoff && value.get() !== void 0) {
        let finalKeyframe = getFinalKeyframe(keyframes2, valueTransition);
        if (finalKeyframe !== void 0) {
          frame.update(() => {
            value.set(finalKeyframe), valueTransition.onUpdate?.(finalKeyframe), onComplete(), valueTransition.onComplete?.();
          });
          return;
        }
      }
      let velocity = "velocity" in valueTransition ? valueTransition.velocity : value.getVelocity(), composition2 = getComposition?.(name, value, composes), parent = ref.animation || (ref.animation = new MultiValueAnimation(base.driver)), parentOptions = parent.options;
      base.autoplay === !1 && (parentOptions.autoplay = !1), parentOptions.startTime ?? (parentOptions.startTime = base.startTime);
      let resolveElement = isHandoff || base.isSync ? void 0 : element, options = {
        ...base,
        element: resolveElement,
        ease: composition2 ? base.ease : planEase(plan),
        keyframes: keyframes2,
        times: valueTransition.times,
        delay: delay2,
        velocity,
        motionValue: value
      }, { type } = options, springs = composition2 && (type === "spring" || type === spring) && !velocity && (ref.springs || (ref.springs = {})), track = parent.add(options, value, plan, onComplete);
      return track.composition = composition2, resolve(track, parent, value, resolveElement, springs), shared || parent.start(), track;
    };
  }
});

// node_modules/motion-dom/dist/es/animation/utils/css-variables-conversion.mjs
function parseCSSVariable(current) {
  let match = splitCSSVariableRegex.exec(current);
  if (!match)
    return [,];
  let [, token1, token2, fallback] = match;
  return [`--${token1 ?? token2}`, fallback];
}
function getVariableValue(current, element, depth = 1) {
  let [token, fallback] = parseCSSVariable(current);
  if (!token)
    return;
  let resolved = window.getComputedStyle(element).getPropertyValue(token);
  if (resolved) {
    let trimmed = resolved.trim();
    return isNumericalString(trimmed) ? parseFloat(trimmed) : trimmed;
  }
  return isCSSVariableToken(fallback) ? getVariableValue(fallback, element, depth + 1) : fallback;
}
var splitCSSVariableRegex, init_css_variables_conversion = __esm({
  "node_modules/motion-dom/dist/es/animation/utils/css-variables-conversion.mjs"() {
    init_es();
    init_is_css_variable();
    splitCSSVariableRegex = // eslint-disable-next-line redos-detector/no-unsafe-regex -- false positive, as it can match a lot of words
    /^var\(--(?:([\w-]+)|([\w-]+), ?([a-zA-Z\d ()%#.,-]+))\)/u;
  }
});

// node_modules/motion-dom/dist/es/animation/interfaces/motion-value.mjs
var animateMotionValue, init_motion_value = __esm({
  "node_modules/motion-dom/dist/es/animation/interfaces/motion-value.mjs"() {
    init_multi_value();
    init_TransformAnimation();
    animateMotionValue = (name, value, target, transition, element, isHandoff) => startValueAnimation(void 0, name, value, target, transition, getTransformComposition, element, !1, isHandoff);
  }
});

// node_modules/motion-dom/dist/es/render/utils/keys-position.mjs
var positionalKeys, init_keys_position = __esm({
  "node_modules/motion-dom/dist/es/render/utils/keys-position.mjs"() {
    init_keys_transform();
    positionalKeys = /* @__PURE__ */ new Set([
      "width",
      "height",
      "top",
      "left",
      "right",
      "bottom",
      ...transformPropOrder
    ]);
  }
});

// node_modules/motion-dom/dist/es/render/utils/resolve-variants.mjs
function getValueState(visualElement) {
  let state = [{}, {}];
  return visualElement?.values.forEach((value, key) => {
    state[0][key] = value.get(), state[1][key] = value.getVelocity();
  }), state;
}
function resolveVariantFromProps(props, definition, custom, visualElement) {
  let resolveFunction = (def) => typeof def == "function" ? def(custom !== void 0 ? custom : props.custom, ...getValueState(visualElement)) : def;
  return definition = resolveFunction(definition), typeof definition == "string" && (definition = props.variants && props.variants[definition]), resolveFunction(definition);
}
var init_resolve_variants = __esm({
  "node_modules/motion-dom/dist/es/render/utils/resolve-variants.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/render/utils/resolve-dynamic-variants.mjs
function resolveVariant(visualElement, definition, custom) {
  return resolveVariantFromProps(visualElement.getProps(), definition, custom, visualElement);
}
var getTypeCustom, init_resolve_dynamic_variants = __esm({
  "node_modules/motion-dom/dist/es/render/utils/resolve-dynamic-variants.mjs"() {
    init_resolve_variants();
    getTypeCustom = (visualElement, type) => type === "exit" ? visualElement.presenceContext?.custom : void 0;
  }
});

// node_modules/motion-dom/dist/es/render/utils/is-keyframes-target.mjs
var isKeyframesTarget, init_is_keyframes_target = __esm({
  "node_modules/motion-dom/dist/es/render/utils/is-keyframes-target.mjs"() {
    isKeyframesTarget = (v) => Array.isArray(v);
  }
});

// node_modules/motion-dom/dist/es/render/utils/setters.mjs
function setMotionValue(visualElement, key, value) {
  visualElement.hasValue(key) ? visualElement.getValue(key).set(value) : visualElement.addValue(key, motionValue(value));
}
function resolveFinalValueInKeyframes(v) {
  return isKeyframesTarget(v) ? v[v.length - 1] || 0 : v;
}
function setTarget(visualElement, definition) {
  let resolved = resolveVariant(visualElement, definition), { transitionEnd = {}, transition = {}, ...target } = resolved || {};
  target = { ...target, ...transitionEnd };
  for (let key in target) {
    let value = resolveFinalValueInKeyframes(target[key]);
    setMotionValue(visualElement, key, value);
  }
}
var init_setters = __esm({
  "node_modules/motion-dom/dist/es/render/utils/setters.mjs"() {
    init_value();
    init_resolve_dynamic_variants();
    init_is_keyframes_target();
  }
});

// node_modules/motion-dom/dist/es/value/utils/is-motion-value.mjs
var isMotionValue, init_is_motion_value = __esm({
  "node_modules/motion-dom/dist/es/value/utils/is-motion-value.mjs"() {
    isMotionValue = (value) => !!(value && value.getVelocity);
  }
});

// node_modules/motion-dom/dist/es/value/will-change/is.mjs
function isWillChangeMotionValue(value) {
  return !!(isMotionValue(value) && value.add);
}
var init_is = __esm({
  "node_modules/motion-dom/dist/es/value/will-change/is.mjs"() {
    init_is_motion_value();
  }
});

// node_modules/motion-dom/dist/es/value/will-change/add-will-change.mjs
function addValueToWillChange(visualElement, key) {
  let willChange = visualElement.getValue("willChange");
  if (isWillChangeMotionValue(willChange))
    return willChange.add(key);
  if (!willChange && MotionGlobalConfig.WillChange) {
    let newWillChange = new MotionGlobalConfig.WillChange("auto");
    visualElement.addValue("willChange", newWillChange), newWillChange.add(key);
  }
}
var init_add_will_change = __esm({
  "node_modules/motion-dom/dist/es/value/will-change/add-will-change.mjs"() {
    init_es();
    init_is();
  }
});

// node_modules/motion-dom/dist/es/animation/optimized-appear/data-id.mjs
var optimizedAppearDataAttribute, init_data_id = __esm({
  "node_modules/motion-dom/dist/es/animation/optimized-appear/data-id.mjs"() {
    optimizedAppearDataAttribute = "data-framer-appear-id";
  }
});

// node_modules/motion-dom/dist/es/animation/optimized-appear/get-appear-id.mjs
function getOptimisedAppearId(visualElement) {
  return visualElement.props[optimizedAppearDataAttribute];
}
var init_get_appear_id = __esm({
  "node_modules/motion-dom/dist/es/animation/optimized-appear/get-appear-id.mjs"() {
    init_data_id();
  }
});

// node_modules/motion-dom/dist/es/animation/interfaces/visual-element-target.mjs
function shouldBlockAnimation({ protectedKeys, needsAnimating }, key) {
  let shouldBlock = key in protectedKeys && !needsAnimating[key];
  return needsAnimating[key] = !1, shouldBlock;
}
function animateTarget(visualElement, targetAndTransition, { delay: delay2 = 0, transitionOverride, type } = {}) {
  let { transition, transitionEnd, ...target } = targetAndTransition, defaultTransition = visualElement.getDefaultTransition();
  transition = transition ? resolveTransition(transition, defaultTransition) : defaultTransition;
  let reduceMotion = transition?.reduceMotion, skipAnimations = transition?.skipAnimations;
  transitionOverride && (transition = transitionOverride);
  let animations = [], ref = {}, handoffRef = {}, animationTypeState = type && visualElement.animationState?.getState()[type], path = transition?.path;
  path && (path.animateValues ? path.animateValues((key) => visualElement.getValue(key, visualElement.latestValues[key] ?? 0), target, transition, delay2, animations) : path.animateVisualElement?.(visualElement, target, transition, delay2, animations));
  for (let key in target) {
    let value = visualElement.getValue(key, visualElement.latestValues[key] ?? null), valueTarget = target[key];
    if (valueTarget === void 0 || animationTypeState && shouldBlockAnimation(animationTypeState, key))
      continue;
    let valueTransition = {
      delay: delay2,
      ...getValueTransition(animationTypeState?.out[key] || transition, key)
    };
    skipAnimations && (valueTransition.skipAnimations = !0);
    let currentValue = value.get();
    if (currentValue !== void 0 && !value.isAnimating() && !Array.isArray(valueTarget) && valueTarget === currentValue && !valueTransition.velocity) {
      frame.update(() => value.set(valueTarget));
      continue;
    }
    let isHandoff = !1;
    if (isBrowser2 && window.MotionHandoffAnimation) {
      let appearId = getOptimisedAppearId(visualElement);
      if (appearId) {
        let startTime = window.MotionHandoffAnimation(appearId, key, frame);
        startTime !== null && (valueTransition.startTime = startTime, isHandoff = !0);
      }
    }
    addValueToWillChange(visualElement, key);
    let shouldReduceMotion = reduceMotion ?? visualElement.shouldReduceMotion;
    value.run(startValueAnimation(isHandoff ? handoffRef : ref, key, value, valueTarget, shouldReduceMotion && positionalKeys.has(key) ? { type: !1 } : valueTransition, getTransformComposition, visualElement, !1, isHandoff));
    let animation = value.animation;
    animation && animations.push(animation);
  }
  if (ref.animation?.start(), handoffRef.animation?.start(), transitionEnd) {
    let applyTransitionEnd = () => frame.update(() => setTarget(visualElement, transitionEnd));
    animations.length ? Promise.all(animations).then(applyTransitionEnd) : applyTransitionEnd();
  }
  return animations;
}
var isBrowser2, init_visual_element_target = __esm({
  "node_modules/motion-dom/dist/es/animation/interfaces/visual-element-target.mjs"() {
    init_get_value_transition();
    init_resolve_transition();
    init_keys_position();
    init_setters();
    init_add_will_change();
    init_get_appear_id();
    init_multi_value();
    init_TransformAnimation();
    init_frame();
    isBrowser2 = typeof window < "u";
  }
});

// node_modules/motion-dom/dist/es/animation/interfaces/visual-element-variant.mjs
function animateVariant(visualElement, variant, options = {}) {
  let resolved = resolveVariant(visualElement, variant, getTypeCustom(visualElement, options.type)), transition = options.transitionOverride || (resolved?.transition ?? (visualElement.getDefaultTransition() || {})), getAnimation = () => Promise.all(resolved ? animateTarget(visualElement, resolved, options) : []), getChildAnimations = (delay2 = 0) => {
    let { variantChildren } = visualElement, { delayChildren = 0, staggerChildren, staggerDirection } = transition, animations = [], order = variantChildren && (typeof delayChildren == "function" || staggerChildren) && getChildOrder(variantChildren);
    return variantChildren?.forEach((child) => {
      child.notify("AnimationStart", variant), animations.push(animateVariant(child, variant, {
        ...options,
        delay: delay2 + (typeof delayChildren == "function" ? 0 : delayChildren) + calcChildStagger(variantChildren, child, delayChildren, staggerChildren, staggerDirection, order || void 0)
      }).then(() => child.notify("AnimationComplete", variant)));
    }), Promise.all(animations);
  }, { when } = transition;
  return when ? when === "beforeChildren" ? getAnimation().then(() => getChildAnimations()) : getChildAnimations().then(getAnimation) : Promise.all([getAnimation(), getChildAnimations(options.delay)]);
}
var init_visual_element_variant = __esm({
  "node_modules/motion-dom/dist/es/animation/interfaces/visual-element-variant.mjs"() {
    init_resolve_dynamic_variants();
    init_calc_child_stagger();
    init_visual_element_target();
  }
});

// node_modules/motion-dom/dist/es/animation/interfaces/visual-element.mjs
function animateVisualElement(visualElement, definition, options = {}) {
  return visualElement.notify("AnimationStart", definition), (Array.isArray(definition) ? Promise.all(definition.map((variant) => animateVariant(visualElement, variant, options))) : typeof definition == "string" ? animateVariant(visualElement, definition, options) : Promise.all(animateTarget(visualElement, resolveVariant(visualElement, definition, options.custom), options))).then(() => {
    visualElement.notify("AnimationComplete", definition);
  });
}
var init_visual_element = __esm({
  "node_modules/motion-dom/dist/es/animation/interfaces/visual-element.mjs"() {
    init_resolve_dynamic_variants();
    init_visual_element_target();
    init_visual_element_variant();
  }
});

// node_modules/motion-dom/dist/es/value/types/auto.mjs
var auto, init_auto = __esm({
  "node_modules/motion-dom/dist/es/value/types/auto.mjs"() {
    auto = {
      test: (v) => v === "auto",
      parse: (v) => v
    };
  }
});

// node_modules/motion-dom/dist/es/value/types/test.mjs
var testValueType, init_test = __esm({
  "node_modules/motion-dom/dist/es/value/types/test.mjs"() {
    testValueType = (v) => (type) => type.test(v);
  }
});

// node_modules/motion-dom/dist/es/value/types/dimensions.mjs
var dimensionValueTypes, findDimensionValueType, init_dimensions = __esm({
  "node_modules/motion-dom/dist/es/value/types/dimensions.mjs"() {
    init_auto();
    init_numbers();
    init_units();
    init_test();
    dimensionValueTypes = [number, px, percent, degrees, vw, vh, auto], findDimensionValueType = (v) => dimensionValueTypes.find(testValueType(v));
  }
});

// node_modules/motion-dom/dist/es/animation/keyframes/utils/is-none.mjs
function isNone(value) {
  return typeof value == "number" ? value === 0 : value !== null ? value === "none" || value === "0" || isZeroValueString(value) : !0;
}
var init_is_none = __esm({
  "node_modules/motion-dom/dist/es/animation/keyframes/utils/is-none.mjs"() {
    init_es();
  }
});

// node_modules/motion-dom/dist/es/animation/keyframes/utils/make-none-animatable.mjs
function makeNoneKeyframesAnimatable(unresolvedKeyframes, noneKeyframeIndexes, name) {
  let i = 0, animatableTemplate;
  for (; i < unresolvedKeyframes.length && !animatableTemplate; ) {
    let keyframe = unresolvedKeyframes[i];
    typeof keyframe == "string" && !invalidTemplates.has(keyframe) && hasComplexValues(keyframe) && (animatableTemplate = unresolvedKeyframes[i]), i++;
  }
  if (animatableTemplate && name)
    for (let noneIndex of noneKeyframeIndexes)
      unresolvedKeyframes[noneIndex] !== animatableTemplate && (unresolvedKeyframes[noneIndex] = getAnimatableNone2(name, animatableTemplate));
}
var invalidTemplates, init_make_none_animatable = __esm({
  "node_modules/motion-dom/dist/es/animation/keyframes/utils/make-none-animatable.mjs"() {
    init_complex();
    init_animatable_none();
    invalidTemplates = /* @__PURE__ */ new Set(["auto", "none", "0"]);
  }
});

// node_modules/motion-dom/dist/es/animation/keyframes/DOMKeyframesResolver.mjs
var DOMKeyframesResolver, init_DOMKeyframesResolver = __esm({
  "node_modules/motion-dom/dist/es/animation/keyframes/DOMKeyframesResolver.mjs"() {
    init_keys_position();
    init_dimensions();
    init_css_variables_conversion();
    init_is_css_variable();
    init_KeyframesResolver();
    init_is_none();
    init_make_none_animatable();
    init_unit_conversion();
    DOMKeyframesResolver = class extends KeyframeResolver {
      /**
       * Passes isAsync to the base constructor rather than setting it as a
       * class field, which would compile to a constructor that spreads
       * `arguments` into super(). That spread is slow in the interpreter,
       * and animate() constructs one resolver per value.
       */
      constructor(unresolvedKeyframes, onComplete, name, motionValue2, element) {
        super(unresolvedKeyframes, onComplete, name, motionValue2, element, !0);
      }
      /**
       * Keyframes that don't need reading from the DOM, or measuring,
       * resolve straight away rather than in the frame loop's batched read.
       */
      scheduleResolve() {
        if (this.canReadNow() && (this.readKeyframes(), !this.needsMeasurement))
          return this.complete();
        super.scheduleResolve();
      }
      canReadNow() {
        let { unresolvedKeyframes, element, motionValue: motionValue2 } = this, origin = unresolvedKeyframes[0] ?? motionValue2?.get();
        if (!element?.current || origin === void 0)
          return !1;
        for (let i = 0; i < unresolvedKeyframes.length; i++)
          if (containsCSSVariable(i ? unresolvedKeyframes[i] : origin))
            return !1;
        return !0;
      }
      readKeyframes() {
        let { unresolvedKeyframes, element, name } = this;
        if (!element?.current)
          return;
        super.readKeyframes();
        for (let i = 0; i < unresolvedKeyframes.length; i++) {
          let keyframe = unresolvedKeyframes[i];
          if (typeof keyframe == "string" && (keyframe = keyframe.trim(), isCSSVariableToken(keyframe))) {
            let resolved = getVariableValue(keyframe, element.current);
            resolved !== void 0 && (unresolvedKeyframes[i] = resolved), i === unresolvedKeyframes.length - 1 && (this.finalKeyframe = keyframe);
          }
        }
        if (this.resolveNoneKeyframes(), !positionalKeys.has(name) || unresolvedKeyframes.length !== 2)
          return;
        let [origin, target] = unresolvedKeyframes;
        if (typeof origin == "number" && typeof target == "number")
          return;
        let originType = findDimensionValueType(origin), targetType = findDimensionValueType(target), originHasVar = containsCSSVariable(origin), targetHasVar = containsCSSVariable(target);
        if (originHasVar !== targetHasVar && positionalValues[name]) {
          this.needsMeasurement = !0;
          return;
        }
        if (originType !== targetType)
          if (isNumOrPxType(originType) && isNumOrPxType(targetType))
            for (let i = 0; i < unresolvedKeyframes.length; i++) {
              let value = unresolvedKeyframes[i];
              typeof value == "string" && (unresolvedKeyframes[i] = parseFloat(value));
            }
          else positionalValues[name] && (this.needsMeasurement = !0);
      }
      resolveNoneKeyframes() {
        let { unresolvedKeyframes, name } = this, noneKeyframeIndexes = [];
        for (let i = 0; i < unresolvedKeyframes.length; i++)
          (unresolvedKeyframes[i] === null || isNone(unresolvedKeyframes[i])) && noneKeyframeIndexes.push(i);
        noneKeyframeIndexes.length && makeNoneKeyframesAnimatable(unresolvedKeyframes, noneKeyframeIndexes, name);
      }
      measure() {
        let { element, name } = this;
        return positionalValues[name](window.getComputedStyle(element.current), () => element.measureViewportBox());
      }
      measureInitialState() {
        let { element, unresolvedKeyframes, name } = this;
        if (!element?.current)
          return;
        name === "height" && (this.suspendedScrollY = window.pageYOffset), this.measuredOrigin = this.measure(), unresolvedKeyframes[0] = this.measuredOrigin;
        let measureKeyframe = unresolvedKeyframes[unresolvedKeyframes.length - 1];
        measureKeyframe !== void 0 && this.motionValue?.jump(measureKeyframe, !1);
      }
      measureEndState() {
        let { element, unresolvedKeyframes } = this;
        if (!element?.current)
          return;
        this.motionValue?.jump(this.measuredOrigin, !1);
        let finalKeyframeIndex = unresolvedKeyframes.length - 1, finalKeyframe = unresolvedKeyframes[finalKeyframeIndex];
        unresolvedKeyframes[finalKeyframeIndex] = this.measure(), finalKeyframe !== null && this.finalKeyframe === void 0 && (this.finalKeyframe = finalKeyframe), this.resolveNoneKeyframes();
      }
    };
  }
});

// node_modules/motion-dom/dist/es/render/store.mjs
var nodeStore, init_store = __esm({
  "node_modules/motion-dom/dist/es/render/store.mjs"() {
    nodeStore = /* @__PURE__ */ new WeakMap();
  }
});

// node_modules/motion-dom/dist/es/utils/is-html-element.mjs
function isHTMLElement(element) {
  return isObject(element) && "offsetHeight" in element && !("ownerSVGElement" in element);
}
var init_is_html_element = __esm({
  "node_modules/motion-dom/dist/es/utils/is-html-element.mjs"() {
    init_es();
  }
});

// node_modules/motion-dom/dist/es/utils/is-svg-element.mjs
function isSVGElement(element) {
  return isObject(element) && "ownerSVGElement" in element;
}
var init_is_svg_element = __esm({
  "node_modules/motion-dom/dist/es/utils/is-svg-element.mjs"() {
    init_es();
  }
});

// node_modules/motion-dom/dist/es/scope/active.mjs
function addToScope(cleanup) {
  return activeScope.current?.add(cleanup), cleanup;
}
var activeScope, bindToScope, init_active = __esm({
  "node_modules/motion-dom/dist/es/scope/active.mjs"() {
    activeScope = {};
    bindToScope = (callback) => activeScope.current ? activeScope.current.bind(callback) : callback;
  }
});

// node_modules/motion-dom/dist/es/utils/resolve-elements.mjs
function resolveElements(elementOrSelector, scope, selectorCache) {
  if (elementOrSelector == null)
    return [];
  if (elementOrSelector instanceof EventTarget)
    return [elementOrSelector];
  if (typeof elementOrSelector == "string") {
    let root2 = scope ? scope.current : activeScope.current?.root || document, elements = selectorCache?.[elementOrSelector] ?? root2.querySelectorAll(elementOrSelector);
    return elements ? Array.from(elements) : [];
  }
  return Array.from(elementOrSelector).filter((element) => element != null);
}
var init_resolve_elements = __esm({
  "node_modules/motion-dom/dist/es/utils/resolve-elements.mjs"() {
    init_active();
  }
});

// node_modules/motion-dom/dist/es/projection/geometry/models.mjs
var createAxisDelta, createDelta, createAxis, createBox, init_models = __esm({
  "node_modules/motion-dom/dist/es/projection/geometry/models.mjs"() {
    createAxisDelta = () => ({
      translate: 0,
      scale: 1,
      origin: 0,
      originPoint: 0
    }), createDelta = () => ({
      x: createAxisDelta(),
      y: createAxisDelta()
    }), createAxis = () => ({ min: 0, max: 0 }), createBox = () => ({
      x: createAxis(),
      y: createAxis()
    });
  }
});

// node_modules/motion-dom/dist/es/node/MotionNode.mjs
function getBatch(step) {
  let batch = batches.get(step);
  if (!batch) {
    let created = {
      nodes: [],
      flush: () => {
        let { nodes } = created;
        created.nodes = [];
        for (let i = 0; i < nodes.length; i++)
          nodes[i].flush();
        created.nodes.length && step(created.flush);
      }
    };
    batches.set(step, batch = created);
  }
  return batch;
}
var noProps, batches, MotionNode, init_MotionNode = __esm({
  "node_modules/motion-dom/dist/es/node/MotionNode.mjs"() {
    init_frame();
    init_frame_data();
    init_models();
    init_value();
    noProps = {}, batches = /* @__PURE__ */ new Map();
    MotionNode = class {
      /**
       * @param step - The frameloop step writes are scheduled in. Defaults
       * to `frame.render`. Nodes that feed a render loop running in
       * `frame.render` (GPU scenes) should write in `frame.preRender`.
       * @param isSync - During a frame, write each change as it's made
       * rather than in `step`, for subjects a write can't make the browser
       * lay out, like plain objects and 3D scenes. Outside a frame, changes
       * still wait for `step`.
       */
      constructor(step = frame.render, isSync) {
        this.step = step, this.isSync = isSync, this.current = null, this.latestValues = {}, this.values = /* @__PURE__ */ new Map(), this.bindings = {}, this.pending = [], this.numPending = 0, this.batch = getBatch(step);
      }
      /**
       * Bind `value` to `name`, writing it with `render` whenever it changes.
       *
       * @param render - Writes to the subject. Reads `latestValues`, or the
       * motion value itself. Keys that write the same thing pass the same
       * function, marked `shared`.
       */
      set(name, value, render) {
        this.unbind(name);
        let { latestValues, isSync, onChange: notify2 } = this, binding = {
          render,
          value,
          onChange: void 0
        };
        if (this.bindings[name] = binding, value) {
          this.values.set(name, value);
          let latest = value.get();
          latest !== void 0 && (latestValues[name] = latest, render && !this.isSilent && this.schedule(render)), value.addChangeSubscriber(binding.onChange = (v) => {
            isSync && frameData.isProcessing ? render?.(v) : (latestValues[name] = v, notify2?.call(this, name), render && this.schedule(render));
          });
        } else render && this.schedule(render);
        return () => {
          this.bindings[name] === binding && (this.unbind(name), this.values.delete(name));
        };
      }
      unbind(name) {
        let binding = this.bindings[name];
        if (!binding)
          return;
        let { render } = binding;
        if (this.stop(binding), render)
          if (render.shared)
            this.schedule(render);
          else {
            let { pending } = this;
            for (let i = 0; i < this.numPending; i++)
              pending[i] === render && (pending[i] = pending[--this.numPending]);
          }
        this.bindings[name] = void 0;
      }
      /**
       * Stop a binding listening to its value.
       */
      stop({ value, onChange, stop }) {
        onChange && value.removeChangeSubscriber(onChange), stop?.();
      }
      /**
       * Bind a key to the subject, with the motion value it has, if any.
       */
      bindValue(name, value) {
        this.bind ? this.bind(this.current, this, name, value) : this.set(name, value);
      }
      /**
       * Add a motion value and bind it to the subject, if there is one.
       * A value that starts undefined (it's read from the subject when it
       * animates) leaves the key's latest value in place.
       */
      addValue(name, value) {
        if (value === this.values.get(name))
          return;
        if (this.current)
          return this.bindValue(name, value);
        this.unbind(name), this.values.set(name, value);
        let latest = value.get();
        latest !== void 0 && (this.latestValues[name] = latest);
      }
      /**
       * Remove a motion value and what binds it to the subject.
       */
      removeValue(name) {
        this.unbind(name), this.values.delete(name), delete this.latestValues[name];
      }
      getValue(name, defaultValue) {
        let value = this.values.get(name);
        return !value && defaultValue !== void 0 && (value = motionValue(defaultValue ?? this.getDefaultValue?.(name), {
          owner: this
        }), this.addValue(name, value)), value;
      }
      /**
       * The current value of a key, read from the subject if the node has
       * never been given one.
       */
      readValue(name, target) {
        return this.latestValues[name] ?? (this.current && this.read?.(this.current, name, target));
      }
      queue(render) {
        let { pending, numPending } = this;
        for (let i = 0; i < numPending; i++)
          if (pending[i] === render)
            return;
        pending[this.numPending++] = render;
      }
      /**
       * Have the node flushed in its step. `immediate`, so a flush asked
       * for by something else in the same step runs in this frame.
       */
      requestFlush() {
        if (this.isScheduled)
          return;
        this.isScheduled = !0;
        let { batch } = this;
        batch.nodes.length || this.step(batch.flush, !1, !0), batch.nodes.push(this);
      }
      schedule(render) {
        this.requestFlush(), this.queue(render);
      }
      /**
       * Run the pending writes. Resetting the count first means a write
       * scheduled while flushing lands in the next frame, as with the
       * frameloop itself.
       */
      flush() {
        this.isScheduled = !1, this.isAllPending && (this.isAllPending = !1, this.queueAll());
        let { pending, numPending } = this;
        this.numPending = 0;
        for (let i = 0; i < numPending; i++)
          pending[i]();
      }
      /**
       * Queue every key that has a value, or with `test`, those it passes.
       * One that hasn't been read from the subject yet has nothing to
       * write, and writing first could change what is read.
       */
      queueAll(test3) {
        let { bindings, latestValues } = this;
        for (let name in bindings) {
          let render = bindings[name]?.render;
          render && latestValues[name] !== void 0 && (!test3 || test3(name)) && this.queue(render);
        }
      }
      /**
       * Write every key now, e.g. so the subject can be measured.
       */
      render() {
        this.current && (this.isAllPending = !0, this.flush());
      }
      measureViewportBox() {
        return createBox();
      }
      getProps() {
        return noProps;
      }
    };
  }
});

// node_modules/motion-dom/dist/es/effects/style/index.mjs
var sharedRender, svgLength, styleValue, noTemplateTransforms, getTransformRender, getStyleRender, getValueRender, addStyleValue, readStyleValue, init_style = __esm({
  "node_modules/motion-dom/dist/es/effects/style/index.mjs"() {
    init_registry();
    init_is_css_var();
    init_accelerated_values();
    init_parse_transform();
    init_build_transform();
    init_keys_transform();
    init_number2();
    init_units();
    init_get_as_type();
    init_output();
    sharedRender = (node, name, create) => {
      let shared = node.shared || (node.shared = {});
      return shared[name] || (shared[name] = Object.assign(create(), { shared: !0 }));
    }, svgLength = /^(c[xy]|r[xy]?)$/, styleValue = (node, key) => getValueAsType(node.latestValues[key], numberValueTypes[key] || (svgLength.test(key) ? px : void 0)), noTemplateTransforms = {}, getTransformRender = (element, node, key) => {
      let render = sharedRender(node, "transform", () => {
        let keys2 = [], isAnimating = (key2) => node.values?.get(key2)?.isAnimating(), order2 = node.scheduleRender ? void 0 : keys2, { style } = element, isSVG = element.ownerSVGElement !== void 0 && element.tagName !== "svg", render2 = () => {
          transformGroups.get(element)?.check();
          let { latestValues } = node;
          if (latestValues.transform)
            return;
          let { transformTemplate } = node.getProps(), transform = buildTransform(latestValues, transformTemplate ? {} : noTemplateTransforms, transformTemplate, order2), isHeld2 = transform === "none" && style.transform && style.transform !== "none" && keys2.some(isAnimating);
          style.transform = isHeld2 ? "translateX(0px)" : transform, isHeld2 && node.schedule?.(render2), isSVG && (style.transformOrigin || (style.transformOrigin = "50% 50%"), style.transformBox || (style.transformBox = latestValues.transformBox || node.getProps().style?.transformBox || "fill-box"));
        };
        return Object.assign(render2, { keys: keys2 });
      }), { keys } = render, order = key ? transformPropOrder.indexOf(key) : -1;
      if (order >= 0 && !keys.includes(key)) {
        let i = keys.length;
        for (; i && transformPropOrder.indexOf(keys[i - 1]) > order; )
          i--;
        keys.splice(i, 0, key);
      }
      return render;
    }, getStyleRender = (element, node, key) => transformProps.has(key) ? getTransformRender(element, node, key) : key.startsWith("origin") ? sharedRender(node, "origin", () => () => {
      element.style.transformOrigin = `${styleValue(node, "originX") ?? "50%"} ${styleValue(node, "originY") ?? "50%"} ${styleValue(node, "originZ") ?? 0}`;
    }) : getValueRender(element, node, key), getValueRender = (element, node, key) => {
      let isComposited = acceleratedValues.has(key);
      return () => {
        if (!isComposited) {
          let value = node.values?.get(key);
          value?.isAnimating() && repaintHook.mark?.(element, value);
        }
        setStyle(element, key, styleValue(node, key));
      };
    }, addStyleValue = (element, node, key, value) => node.set(key, value, getStyleRender(element, node, key)), readStyleValue = (element, key) => {
      if (transformProps.has(key))
        return readTransformValue(element, key);
      let computedStyle = getComputedStyle(element), value = isCSSVar(key) ? computedStyle.getPropertyValue(key) : computedStyle[key];
      return typeof value == "string" && value.trim() || 0;
    };
  }
});

// node_modules/motion-dom/dist/es/render/dom/utils/camel-to-dash.mjs
function camelToDash(str) {
  return str.replace(/([A-Z])/g, (match) => `-${match.toLowerCase()}`);
}
var init_camel_to_dash = __esm({
  "node_modules/motion-dom/dist/es/render/dom/utils/camel-to-dash.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/render/svg/utils/build-attrs.mjs
var cssStyleProperties, init_build_attrs = __esm({
  "node_modules/motion-dom/dist/es/render/svg/utils/build-attrs.mjs"() {
    cssStyleProperties = [
      "transform",
      "opacity",
      "clipPath",
      "filter",
      "offsetDistance",
      "offsetPath",
      "offsetRotate",
      "offsetAnchor"
    ];
  }
});

// node_modules/motion-dom/dist/es/effects/attr/index.mjs
function canSetAsProperty(element, name) {
  if (!(name in element))
    return !1;
  let descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), name) || Object.getOwnPropertyDescriptor(element, name);
  return descriptor && typeof descriptor.set == "function";
}
var getAttrRender, init_attr = __esm({
  "node_modules/motion-dom/dist/es/effects/attr/index.mjs"() {
    init_camel_to_dash();
    init_number2();
    init_get_as_type();
    getAttrRender = (element, { latestValues }, key, name = key) => {
      let isProp = canSetAsProperty(element, name);
      !isProp && (name.startsWith("data") || name.startsWith("aria")) && (name = camelToDash(name));
      let type = numberValueTypes[key] || numberValueTypes[name];
      return isProp ? () => {
        element[name] = getValueAsType(latestValues[key], numberValueTypes[key]);
      } : () => {
        let v = getValueAsType(latestValues[key], type);
        v == null ? element.removeAttribute(name) : element.setAttribute(name, String(v));
      };
    };
  }
});

// node_modules/motion-dom/dist/es/effects/svg/index.mjs
function convertAttrKey(key) {
  return key.replace(/^attr([A-Z])/, (_, firstChar) => firstChar.toLowerCase());
}
var isSVGStyle, getSVGValueRender, addSVGValue, readSVGValue, init_svg = __esm({
  "node_modules/motion-dom/dist/es/effects/svg/index.mjs"() {
    init_is_css_var();
    init_camel_to_dash();
    init_build_attrs();
    init_keys_transform();
    init_number2();
    init_attr();
    init_style();
    isSVGStyle = (key) => transformProps.has(key) || key.startsWith("origin") || isCSSVar(key), getSVGValueRender = (element, node, key) => {
      let { latestValues } = node;
      return key.startsWith("path") && !transformProps.has(key) ? key === "pathOffset" ? () => {
        element.setAttribute("pathLength", "1"), element.setAttribute("stroke-dashoffset", `${-latestValues.pathOffset}`);
      } : sharedRender(node, "dash", () => () => {
        let { pathLength = 1, pathSpacing } = latestValues;
        element.setAttribute("pathLength", "1"), element.setAttribute("stroke-dasharray", `${pathLength} ${pathSpacing ?? 1 - Number(pathLength)}`);
      }) : key.startsWith("attr") ? getAttrRender(element, node, key, convertAttrKey(key)) : key === "d" ? () => {
        let d = latestValues.d?.replace(/path\(|["')]/g, "");
        d === void 0 ? element.removeAttribute(key) : element.setAttribute(key, d);
      } : (isSVGStyle(key) || key in element.style && !(key === "offset" && element.tagName === "stop") ? getStyleRender : getAttrRender)(element, node, key);
    }, addSVGValue = (element, node, key, value) => node.set(key, value, getSVGValueRender(element, node, key)), readSVGValue = (element, key) => transformProps.has(key) ? numberValueTypes[key]?.default || 0 : isCSSVar(key) || cssStyleProperties.includes(key) ? readStyleValue(element, key) || element.getAttribute(camelToDash(key)) || 0 : (key = convertAttrKey(key), element.getAttribute(camelToDash(key)) ?? element.getAttribute(key) ?? void 0);
  }
});

// node_modules/motion-dom/dist/es/projection/geometry/conversion.mjs
function convertBoundingBoxToBox({ top, left, right, bottom }) {
  return {
    x: { min: left, max: right },
    y: { min: top, max: bottom }
  };
}
function convertBoxToBoundingBox({ x, y }) {
  return { top: y.min, right: x.max, bottom: y.max, left: x.min };
}
function transformBoxPoints(point, transformPoint2) {
  if (!transformPoint2)
    return point;
  let topLeft = transformPoint2({ x: point.left, y: point.top }), bottomRight = transformPoint2({ x: point.right, y: point.bottom });
  return {
    top: topLeft.y,
    left: topLeft.x,
    bottom: bottomRight.y,
    right: bottomRight.x
  };
}
var init_conversion = __esm({
  "node_modules/motion-dom/dist/es/projection/geometry/conversion.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/projection/utils/measure-viewport-box.mjs
function measureViewportBox(instance, transformPoint2) {
  return convertBoundingBoxToBox(transformBoxPoints(instance.getBoundingClientRect(), transformPoint2));
}
var init_measure_viewport_box = __esm({
  "node_modules/motion-dom/dist/es/projection/utils/measure-viewport-box.mjs"() {
    init_conversion();
  }
});

// node_modules/motion-dom/dist/es/frameloop/microtask.mjs
var microtaskBatcher, microtask, init_microtask = __esm({
  "node_modules/motion-dom/dist/es/frameloop/microtask.mjs"() {
    init_batcher();
    microtaskBatcher = /* @__PURE__ */ createRenderBatcher(queueMicrotask, !1), microtask = microtaskBatcher.schedule;
  }
});

// node_modules/motion-dom/dist/es/frameloop/flush-frame.mjs
function flushFrame() {
  let now2 = time.now();
  frameData.delta = clamp(0, 1e3 / 60, now2 - frameData.timestamp), frameData.timestamp = now2, frameData.isProcessing = !0, frameSteps.update.process(frameData), frameSteps.preRender.process(frameData), frameSteps.render.process(frameData), frameData.isProcessing = !1;
}
var init_flush_frame = __esm({
  "node_modules/motion-dom/dist/es/frameloop/flush-frame.mjs"() {
    init_es();
    init_frame();
    init_frame_data();
    init_sync_time();
  }
});

// node_modules/motion-dom/dist/es/projection/styles/scale-correction.mjs
var scaleCorrectors, init_scale_correction = __esm({
  "node_modules/motion-dom/dist/es/projection/styles/scale-correction.mjs"() {
    scaleCorrectors = {};
  }
});

// node_modules/motion-dom/dist/es/stats/buffer.mjs
var statsBuffer, init_buffer = __esm({
  "node_modules/motion-dom/dist/es/stats/buffer.mjs"() {
    statsBuffer = {
      value: null,
      addProjectionMetrics: null,
      countProjection: void 0
    };
  }
});

// node_modules/motion-dom/dist/es/utils/delay.mjs
function delay(callback, timeout) {
  let start = time.now();
  callback = bindToScope(callback);
  let checkElapsed = ({ timestamp }) => {
    let elapsed = timestamp - start;
    elapsed >= timeout && (cancelFrame(checkElapsed), callback(elapsed - timeout));
  };
  return frame.setup(checkElapsed, !0), addToScope(() => cancelFrame(checkElapsed));
}
var init_delay = __esm({
  "node_modules/motion-dom/dist/es/utils/delay.mjs"() {
    init_sync_time();
    init_active();
    init_frame();
  }
});

// node_modules/motion-dom/dist/es/utils/is-ref-object.mjs
function isRefObject(ref) {
  return ref && typeof ref == "object" && Object.prototype.hasOwnProperty.call(ref, "current");
}
var init_is_ref_object = __esm({
  "node_modules/motion-dom/dist/es/utils/is-ref-object.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/utils/is-svg-svg-element.mjs
function isSVGSVGElement(element) {
  return isSVGElement(element) && element.tagName === "svg";
}
var init_is_svg_svg_element = __esm({
  "node_modules/motion-dom/dist/es/utils/is-svg-svg-element.mjs"() {
    init_is_svg_element();
  }
});

// node_modules/motion-dom/dist/es/value/utils/resolve-motion-value.mjs
function resolveMotionValue(value) {
  return isMotionValue(value) ? value.get() : value;
}
var init_resolve_motion_value = __esm({
  "node_modules/motion-dom/dist/es/value/utils/resolve-motion-value.mjs"() {
    init_is_motion_value();
  }
});

// node_modules/motion-dom/dist/es/utils/border-radius.mjs
var cornerRadiusProps, init_border_radius = __esm({
  "node_modules/motion-dom/dist/es/utils/border-radius.mjs"() {
    cornerRadiusProps = [
      "borderTopLeftRadius",
      "borderTopRightRadius",
      "borderBottomRightRadius",
      "borderBottomLeftRadius"
    ];
  }
});

// node_modules/motion-dom/dist/es/value/utils/as-number.mjs
var asNumber, init_as_number = __esm({
  "node_modules/motion-dom/dist/es/value/utils/as-number.mjs"() {
    asNumber = (v) => typeof v == "number" ? v : parseFloat(v);
  }
});

// node_modules/motion-dom/dist/es/projection/utils/has-transform.mjs
function isIdentityScale(scale2) {
  return scale2 === void 0 || scale2 === 1;
}
function hasScale({ scale: scale2, scaleX: scaleX2, scaleY: scaleY2 }) {
  return !isIdentityScale(scale2) || !isIdentityScale(scaleX2) || !isIdentityScale(scaleY2);
}
function hasTransform(values) {
  return hasScale(values) || has2DTranslate(values) || hasDistortingTransform(values);
}
function hasDistortingTransform(values) {
  return values.z || values.rotate || values.rotateX || values.rotateY || values.rotateZ || values.skewX || values.skewY;
}
function has2DTranslate(values) {
  return is2DTranslate(values.x) || is2DTranslate(values.y);
}
function is2DTranslate(value) {
  return value && value !== "0%";
}
var angleTransforms, init_has_transform = __esm({
  "node_modules/motion-dom/dist/es/projection/utils/has-transform.mjs"() {
    angleTransforms = [
      "rotate",
      "rotateX",
      "rotateY",
      "rotateZ",
      "skewX",
      "skewY"
    ];
  }
});

// node_modules/motion-dom/dist/es/projection/animation/mix-values.mjs
function mixValues(target, follow2, lead, progress2, shouldCrossfadeOpacity, isOnlyMember) {
  shouldCrossfadeOpacity ? (target.opacity = mixNumber(0, lead.opacity ?? 1, easeCrossfadeIn(progress2)), target.opacityExit = mixNumber(follow2.opacity ?? 1, 0, easeCrossfadeOut(progress2))) : isOnlyMember && (target.opacity = mixNumber(follow2.opacity ?? 1, lead.opacity ?? 1, progress2));
  for (let i = 0; i < cornerRadiusProps.length; i++) {
    let borderLabel = cornerRadiusProps[i], followRadius = getRadius(follow2, borderLabel), leadRadius = getRadius(lead, borderLabel);
    if (followRadius === void 0 && leadRadius === void 0)
      continue;
    followRadius || (followRadius = 0), leadRadius || (leadRadius = 0), followRadius === 0 || leadRadius === 0 || isPx(followRadius) === isPx(leadRadius) ? (target[borderLabel] = Math.max(mixNumber(asNumber(followRadius), asNumber(leadRadius), progress2), 0), (percent.test(leadRadius) || percent.test(followRadius)) && (target[borderLabel] += "%")) : target[borderLabel] = leadRadius;
  }
  for (let i = 0; i < angleTransforms.length; i++) {
    let key = angleTransforms[i];
    (follow2[key] || lead[key]) && (target[key] = mixNumber(follow2[key] || 0, lead[key] || 0, progress2));
  }
}
function getRadius(values, radiusName) {
  return values[radiusName] !== void 0 ? values[radiusName] : values.borderRadius;
}
function compress(min, max, easing) {
  return (p) => p < min ? 0 : p > max ? 1 : easing(progress(min, max, p));
}
var isPx, easeCrossfadeIn, easeCrossfadeOut, init_mix_values = __esm({
  "node_modules/motion-dom/dist/es/projection/animation/mix-values.mjs"() {
    init_number();
    init_units();
    init_es();
    init_border_radius();
    init_as_number();
    init_has_transform();
    isPx = (value) => typeof value == "number" || px.test(value);
    easeCrossfadeIn = /* @__PURE__ */ compress(0, 0.5, circOut), easeCrossfadeOut = /* @__PURE__ */ compress(0.5, 0.95, noop);
  }
});

// node_modules/motion-dom/dist/es/projection/animation/layout-velocity.mjs
var pointToProgressVelocity, resolveAutoMass, init_layout_velocity = __esm({
  "node_modules/motion-dom/dist/es/projection/animation/layout-velocity.mjs"() {
    init_es();
    init_spring();
    pointToProgressVelocity = (tx, ty, { x, y }) => {
      let lengthSquared = tx * tx + ty * ty;
      return lengthSquared < 1 ? 0 : -1e3 * (x * tx + y * ty) / lengthSquared;
    }, resolveAutoMass = (t, size = 300) => {
      let mass = clamp(0.25, 2, size / 300), { stiffness, damping } = getSpringOptions({
        ...t,
        duration: t.duration && secondsToMilliseconds(t.duration)
      });
      return { ...t, stiffness, damping: damping * Math.sqrt(mass), mass };
    };
  }
});

// node_modules/motion-dom/dist/es/projection/geometry/copy.mjs
function copyAxisInto(axis, originAxis) {
  axis.min = originAxis.min, axis.max = originAxis.max;
}
function copyBoxInto(box, originBox) {
  copyAxisInto(box.x, originBox.x), copyAxisInto(box.y, originBox.y);
}
function copyAxisDeltaInto(delta, originDelta) {
  delta.translate = originDelta.translate, delta.scale = originDelta.scale, delta.originPoint = originDelta.originPoint, delta.origin = originDelta.origin;
}
var init_copy = __esm({
  "node_modules/motion-dom/dist/es/projection/geometry/copy.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/projection/geometry/delta-apply.mjs
function scalePoint(point, scale2, originPoint) {
  let distanceFromOrigin = point - originPoint, scaled = scale2 * distanceFromOrigin;
  return originPoint + scaled;
}
function applyPointDelta(point, translate, scale2, originPoint, boxScale) {
  return boxScale !== void 0 && (point = scalePoint(point, boxScale, originPoint)), scalePoint(point, scale2, originPoint) + translate;
}
function applyAxisDelta(axis, translate = 0, scale2 = 1, originPoint, boxScale) {
  axis.min = applyPointDelta(axis.min, translate, scale2, originPoint, boxScale), axis.max = applyPointDelta(axis.max, translate, scale2, originPoint, boxScale);
}
function applyBoxDelta(box, { x, y }) {
  applyAxisDelta(box.x, x.translate, x.scale, x.originPoint), applyAxisDelta(box.y, y.translate, y.scale, y.originPoint);
}
function applyTreeDeltas(box, treeScale, treePath, isSharedTransition = !1) {
  let treeLength = treePath.length;
  if (!treeLength)
    return;
  treeScale.x = treeScale.y = 1;
  let node, delta;
  for (let i = 0; i < treeLength; i++)
    node = treePath[i], delta = node.projectionDelta, node.options.visualElement?.props.style?.display !== "contents" && (isSharedTransition === !0 && node.options.layoutScroll && node.scroll && node !== node.root && (translateAxis(box.x, -node.scroll.offset.x), translateAxis(box.y, -node.scroll.offset.y)), delta && (treeScale.x *= delta.x.scale, treeScale.y *= delta.y.scale, applyBoxDelta(box, delta)), isSharedTransition && (isSharedTransition.path?.[i] || isSharedTransition) !== node && hasTransform(node.latestValues) && transformBox(box, node.latestValues, node.layout?.layoutBox));
  treeScale.x < TREE_SCALE_SNAP_MAX && treeScale.x > TREE_SCALE_SNAP_MIN && (treeScale.x = 1), treeScale.y < TREE_SCALE_SNAP_MAX && treeScale.y > TREE_SCALE_SNAP_MIN && (treeScale.y = 1);
}
function translateAxis(axis, distance) {
  axis.min += distance, axis.max += distance;
}
function transformAxis(axis, axisTranslate, axisScale, boxScale, axisOrigin = 0.5) {
  let originPoint = mixNumber(axis.min, axis.max, axisOrigin);
  applyAxisDelta(axis, axisTranslate, axisScale, originPoint, boxScale);
}
function resolveAxisTranslate(value, axis) {
  return typeof value == "string" ? parseFloat(value) / 100 * (axis.max - axis.min) : value;
}
function transformBox(box, transform, sourceBox) {
  let resolveBox = sourceBox ?? box;
  transformAxis(box.x, resolveAxisTranslate(transform.x, resolveBox.x), transform.scaleX, transform.scale, transform.originX), transformAxis(box.y, resolveAxisTranslate(transform.y, resolveBox.y), transform.scaleY, transform.scale, transform.originY);
}
var TREE_SCALE_SNAP_MIN, TREE_SCALE_SNAP_MAX, init_delta_apply = __esm({
  "node_modules/motion-dom/dist/es/projection/geometry/delta-apply.mjs"() {
    init_number();
    init_has_transform();
    TREE_SCALE_SNAP_MIN = 0.999999999999, TREE_SCALE_SNAP_MAX = 1.0000000000001;
  }
});

// node_modules/motion-dom/dist/es/projection/geometry/delta-calc.mjs
function calcLength(axis) {
  return axis.max - axis.min;
}
function isNear(value, target, maxDistance) {
  return Math.abs(value - target) <= maxDistance;
}
function calcAxisDelta(delta, source, target, origin = 0.5) {
  delta.origin = origin, delta.originPoint = mixNumber(source.min, source.max, delta.origin), delta.scale = calcLength(target) / calcLength(source), delta.translate = mixNumber(target.min, target.max, delta.origin) - delta.originPoint, (delta.scale >= SCALE_MIN && delta.scale <= SCALE_MAX || isNaN(delta.scale)) && (delta.scale = 1), (delta.translate >= TRANSLATE_MIN && delta.translate <= TRANSLATE_MAX || isNaN(delta.translate)) && (delta.translate = 0);
}
function calcBoxDelta(delta, source, target, origin) {
  calcAxisDelta(delta.x, source.x, target.x, origin?.originX), calcAxisDelta(delta.y, source.y, target.y, origin?.originY);
}
function calcRelativeAxis(target, relative, parent, anchor2 = 0) {
  let anchorPoint = anchor2 ? mixNumber(parent.min, parent.max, anchor2) : parent.min;
  target.min = anchorPoint + relative.min, target.max = target.min + calcLength(relative);
}
function calcRelativeBox(target, relative, parent, anchor2) {
  calcRelativeAxis(target.x, relative.x, parent.x, anchor2?.x), calcRelativeAxis(target.y, relative.y, parent.y, anchor2?.y);
}
function calcRelativeAxisPosition(target, layout2, parent, anchor2 = 0) {
  let anchorPoint = anchor2 ? mixNumber(parent.min, parent.max, anchor2) : parent.min;
  target.min = layout2.min - anchorPoint, target.max = target.min + calcLength(layout2);
}
function calcRelativePosition(target, layout2, parent, anchor2) {
  calcRelativeAxisPosition(target.x, layout2.x, parent.x, anchor2?.x), calcRelativeAxisPosition(target.y, layout2.y, parent.y, anchor2?.y);
}
var SCALE_PRECISION, SCALE_MIN, SCALE_MAX, TRANSLATE_PRECISION, TRANSLATE_MIN, TRANSLATE_MAX, init_delta_calc = __esm({
  "node_modules/motion-dom/dist/es/projection/geometry/delta-calc.mjs"() {
    init_number();
    SCALE_PRECISION = 1e-4, SCALE_MIN = 1 - SCALE_PRECISION, SCALE_MAX = 1 + SCALE_PRECISION, TRANSLATE_PRECISION = 0.01, TRANSLATE_MIN = 0 - TRANSLATE_PRECISION, TRANSLATE_MAX = 0 + TRANSLATE_PRECISION;
  }
});

// node_modules/motion-dom/dist/es/projection/geometry/delta-remove.mjs
function removePointDelta(point, translate, scale2, originPoint, boxScale) {
  return point -= translate, point = scalePoint(point, 1 / scale2, originPoint), boxScale !== void 0 && (point = scalePoint(point, 1 / boxScale, originPoint)), point;
}
function removeAxisDelta(axis, translate = 0, scale2 = 1, origin = 0.5, boxScale, originAxis = axis, sourceAxis = axis) {
  if (percent.test(translate) && (translate = parseFloat(translate), translate = mixNumber(sourceAxis.min, sourceAxis.max, translate / 100) - sourceAxis.min), typeof translate != "number")
    return;
  let originPoint = mixNumber(originAxis.min, originAxis.max, origin);
  axis === originAxis && (originPoint -= translate), axis.min = removePointDelta(axis.min, translate, scale2, originPoint, boxScale), axis.max = removePointDelta(axis.max, translate, scale2, originPoint, boxScale);
}
function removeAxisTransforms(axis, transforms, [key, scaleKey, originKey], origin, sourceAxis) {
  removeAxisDelta(axis, transforms[key], transforms[scaleKey], transforms[originKey], transforms.scale, origin, sourceAxis);
}
function removeBoxTransforms(box, transforms, originBox, sourceBox) {
  removeAxisTransforms(box.x, transforms, xKeys, originBox?.x, sourceBox?.x), removeAxisTransforms(box.y, transforms, yKeys, originBox?.y, sourceBox?.y);
}
var xKeys, yKeys, init_delta_remove = __esm({
  "node_modules/motion-dom/dist/es/projection/geometry/delta-remove.mjs"() {
    init_number();
    init_units();
    init_delta_apply();
    xKeys = ["x", "scaleX", "originX"], yKeys = ["y", "scaleY", "originY"];
  }
});

// node_modules/motion-dom/dist/es/projection/geometry/round.mjs
function roundAxis(axis, round) {
  axis.min = round(axis.min), axis.max = round(axis.max);
}
function roundBox(box) {
  roundPoint ?? (roundPoint = userAgentContains("applewebkit/") && !userAgentContains("chrome/") ? Math.round : noop), roundAxis(box.x, roundPoint), roundAxis(box.y, roundPoint);
}
var userAgentContains, roundPoint, init_round = __esm({
  "node_modules/motion-dom/dist/es/projection/geometry/round.mjs"() {
    init_es();
    userAgentContains = (string) => typeof navigator < "u" && navigator.userAgent && navigator.userAgent.toLowerCase().includes(string);
  }
});

// node_modules/motion-dom/dist/es/projection/geometry/utils.mjs
function isAxisDeltaZero(delta) {
  return delta.translate === 0 && delta.scale === 1;
}
function isDeltaZero(delta) {
  return isAxisDeltaZero(delta.x) && isAxisDeltaZero(delta.y);
}
function axisEquals(a, b) {
  return a.min === b.min && a.max === b.max;
}
function boxEquals(a, b) {
  return axisEquals(a.x, b.x) && axisEquals(a.y, b.y);
}
function axisEqualsRounded(a, b) {
  return Math.round(a.min) === Math.round(b.min) && Math.round(a.max) === Math.round(b.max);
}
function boxEqualsRounded(a, b) {
  return axisEqualsRounded(a.x, b.x) && axisEqualsRounded(a.y, b.y);
}
function aspectRatio(box) {
  return calcLength(box.x) / calcLength(box.y);
}
function axisDeltaEquals(a, b) {
  return a.translate === b.translate && a.scale === b.scale && a.originPoint === b.originPoint;
}
var init_utils2 = __esm({
  "node_modules/motion-dom/dist/es/projection/geometry/utils.mjs"() {
    init_delta_calc();
  }
});

// node_modules/motion-dom/dist/es/projection/shared/stack.mjs
var NodeStack, init_stack = __esm({
  "node_modules/motion-dom/dist/es/projection/shared/stack.mjs"() {
    init_es();
    NodeStack = class {
      constructor() {
        this.members = [];
      }
      add(node) {
        addUniqueItem(this.members, node);
        for (let i = this.members.length - 1; i >= 0; i--) {
          let member = this.members[i];
          if (member === node || member === this.lead || member === this.prevLead)
            continue;
          let inst = member.instance;
          (!inst || inst.isConnected === !1) && !member.snapshot && (removeItem(this.members, member), member.unmount());
        }
        node.scheduleRender();
      }
      remove(node) {
        if (removeItem(this.members, node), node === this.prevLead && (this.prevLead = void 0), node === this.lead) {
          let prevLead = this.members[this.members.length - 1];
          prevLead && this.promote(prevLead);
        }
      }
      relegate(node) {
        for (let i = this.members.indexOf(node) - 1; i >= 0; i--) {
          let member = this.members[i];
          if (member.isPresent !== !1 && member.instance?.isConnected !== !1)
            return this.promote(member), !0;
        }
        return !1;
      }
      promote(node, preserveFollowOpacity) {
        let prevLead = this.lead;
        if (node !== prevLead && (this.prevLead = prevLead, this.lead = node, node.show(), prevLead)) {
          prevLead.updateSnapshot(), node.scheduleRender();
          let { layoutDependency: prevDep } = prevLead.options, { layoutDependency: nextDep } = node.options;
          (prevDep === void 0 || prevDep !== nextDep) && (node.resumeFrom = prevLead, preserveFollowOpacity && (prevLead.preserveOpacity = !0), prevLead.snapshot && (node.snapshot = prevLead.snapshot, node.snapshot.latestValues = prevLead.animationValues || prevLead.latestValues), node.root?.isUpdating && (node.isLayoutDirty = !0)), node.options.crossfade === !1 && prevLead.hide();
        }
      }
      exitAnimationComplete() {
        this.members.forEach((member) => {
          member.options.onExitComplete?.(), member.resumingFrom?.options.onExitComplete?.();
        });
      }
      scheduleRender() {
        this.members.forEach((member) => member.instance && member.scheduleRender(!1));
      }
      removeLeadSnapshot() {
        this.lead?.snapshot && (this.lead.snapshot = void 0);
      }
    };
  }
});

// node_modules/motion-dom/dist/es/projection/styles/scale-border-radius.mjs
function pixelsToPercent(pixels, axis) {
  return axis.max === axis.min ? 0 : pixels / (axis.max - axis.min) * 100;
}
var correctBorderRadius, init_scale_border_radius = __esm({
  "node_modules/motion-dom/dist/es/projection/styles/scale-border-radius.mjs"() {
    init_units();
    correctBorderRadius = {
      correct: (latest, node) => {
        if (!node.target)
          return latest;
        if (typeof latest == "string")
          if (px.test(latest))
            latest = parseFloat(latest);
          else
            return latest;
        let x = pixelsToPercent(latest, node.target.x), y = pixelsToPercent(latest, node.target.y);
        return `${x}% ${y}%`;
      }
    };
  }
});

// node_modules/motion-dom/dist/es/projection/styles/scale-box-shadow.mjs
var lastShadow, lastValues, lastTemplate, correctBoxShadow, init_scale_box_shadow = __esm({
  "node_modules/motion-dom/dist/es/projection/styles/scale-box-shadow.mjs"() {
    init_complex();
    init_number();
    correctBoxShadow = {
      correct: (latest, { treeScale, projectionDelta }) => {
        if (latest !== lastShadow) {
          let info = analyseComplexValue(latest);
          lastShadow = latest, lastValues = info.values, lastTemplate = buildTransformer(info);
        }
        if (lastValues.length > 5)
          return latest;
        let shadow = lastValues.slice(), template = lastTemplate, offset = typeof shadow[0] != "number" ? 1 : 0, xScale = projectionDelta.x.scale * treeScale.x, yScale = projectionDelta.y.scale * treeScale.y;
        shadow[0 + offset] /= xScale, shadow[1 + offset] /= yScale;
        let averageScale = mixNumber(xScale, yScale, 0.5);
        return typeof shadow[2 + offset] == "number" && (shadow[2 + offset] /= averageScale), typeof shadow[3 + offset] == "number" && (shadow[3 + offset] /= averageScale), template(shadow);
      }
    };
  }
});

// node_modules/motion-dom/dist/es/projection/styles/default-scale-correctors.mjs
var defaultScaleCorrectors, init_default_scale_correctors = __esm({
  "node_modules/motion-dom/dist/es/projection/styles/default-scale-correctors.mjs"() {
    init_border_radius();
    init_scale_border_radius();
    init_scale_box_shadow();
    defaultScaleCorrectors = {
      borderRadius: /* @__PURE__ */ Object.assign({}, correctBorderRadius, {
        applyTo: /* @__PURE__ */ cornerRadiusProps.slice()
      }),
      borderTopLeftRadius: correctBorderRadius,
      borderTopRightRadius: correctBorderRadius,
      borderBottomLeftRadius: correctBorderRadius,
      borderBottomRightRadius: correctBorderRadius,
      boxShadow: correctBoxShadow
    };
  }
});

// node_modules/motion-dom/dist/es/projection/styles/transform.mjs
function buildProjectionTransform(delta, treeScale, latestTransform) {
  let transform = "", xTranslate = delta.x.translate / treeScale.x, yTranslate = delta.y.translate / treeScale.y, zTranslate = latestTransform?.z || 0;
  zTranslate ? transform = `translate3d(${xTranslate}px, ${yTranslate}px, ${zTranslate}px) ` : (xTranslate || yTranslate) && (transform = `translate(${xTranslate}px, ${yTranslate}px) `);
  let angles = "";
  if (latestTransform) {
    let { transformPerspective } = latestTransform;
    transformPerspective && (transform = `perspective(${transformPerspective}px) ${transform}`);
    for (let i = 0; i < angleTransforms.length; i++) {
      let key = angleTransforms[i], value = latestTransform[key];
      value && (angles += `${key}(${value}deg) `), !i && latestTransform.pathRotation && (angles += `rotate(${latestTransform.pathRotation}deg) `);
    }
  }
  if (angles) {
    (treeScale.x !== 1 || treeScale.y !== 1) && (transform += `scale(${1 / treeScale.x}, ${1 / treeScale.y}) `), transform += angles;
    let elementScaleX = delta.x.scale * treeScale.x, elementScaleY = delta.y.scale * treeScale.y;
    (elementScaleX !== 1 || elementScaleY !== 1) && (transform += `scale(${elementScaleX}, ${elementScaleY})`);
  } else delta.x.scale !== 1 || delta.y.scale !== 1 ? transform += `scale(${delta.x.scale}, ${delta.y.scale})` : !transform && (treeScale.x !== 1 || treeScale.y !== 1) && (transform = "scale(1, 1)");
  return transform || "none";
}
var init_transform2 = __esm({
  "node_modules/motion-dom/dist/es/projection/styles/transform.mjs"() {
    init_has_transform();
  }
});

// node_modules/motion-dom/dist/es/projection/utils/each-axis.mjs
function eachAxis(callback) {
  return [callback("x"), callback("y")];
}
var init_each_axis = __esm({
  "node_modules/motion-dom/dist/es/projection/utils/each-axis.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/projection/utils/compare-by-depth.mjs
var compareByDepth, init_compare_by_depth = __esm({
  "node_modules/motion-dom/dist/es/projection/utils/compare-by-depth.mjs"() {
    compareByDepth = (a, b) => a.depth - b.depth;
  }
});

// node_modules/motion-dom/dist/es/projection/utils/flat-tree.mjs
var FlatTree, init_flat_tree = __esm({
  "node_modules/motion-dom/dist/es/projection/utils/flat-tree.mjs"() {
    init_compare_by_depth();
    FlatTree = class {
      constructor() {
        this.children = /* @__PURE__ */ new Set();
      }
      add(child) {
        this.children.add(child), this.sorted = void 0;
      }
      remove(child) {
        this.children.delete(child) && (this.sorted = void 0);
      }
      forEach(callback) {
        let { children } = this, sorted = this.sorted || (this.sorted = [...children].sort(compareByDepth));
        for (let i = 0; i < sorted.length; i++) {
          let child = sorted[i];
          (sorted === this.sorted || children.has(child)) && callback(child);
        }
      }
    };
  }
});

// node_modules/motion-dom/dist/es/projection/node/state.mjs
var globalProjectionState, init_state = __esm({
  "node_modules/motion-dom/dist/es/projection/node/state.mjs"() {
    globalProjectionState = {
      /**
       * Global flag as to whether the tree has animated since the last time
       * we resized the window
       */
      hasAnimatedSinceResize: !0,
      /**
       * We set this to true once, on the first update. Any nodes added to the tree beyond that
       * update will be given a `data-projection-id` attribute.
       */
      hasEverUpdated: !1
    };
  }
});

// node_modules/motion-dom/dist/es/projection/node/create-projection-node.mjs
function cancelTreeOptimisedTransformAnimations(projectionNode) {
  if (projectionNode.hasCheckedOptimisedAppear = !0, projectionNode.root === projectionNode)
    return;
  let { visualElement } = projectionNode.options;
  if (!visualElement)
    return;
  let appearId = getOptimisedAppearId(visualElement);
  if (window.MotionHasOptimisedAnimation(appearId, "transform")) {
    let { layout: layout2, layoutId } = projectionNode.options;
    window.MotionCancelOptimisedAnimation(appearId, "transform", frame, !(layout2 || layoutId));
  }
  let { parent } = projectionNode;
  parent && !parent.hasCheckedOptimisedAppear && cancelTreeOptimisedTransformAnimations(parent);
}
function getClosestProjectingNode(visualElement) {
  if (visualElement)
    return visualElement.options.allowProjection !== !1 && !visualElement.projection?.isMeasureOnly ? visualElement.projection : getClosestProjectingNode(visualElement.parent);
}
function createProjectionNode({ attachResizeListener, defaultParent, measureScroll: measureScroll2, checkIsScrollRoot, resetTransform }) {
  return Object.assign(scaleCorrectors, {
    ...defaultScaleCorrectors,
    ...scaleCorrectors
  }), class {
    /**
     * Create the projection node of a `motion` component's VisualElement,
     * from its props. This runs while the component renders, before its
     * children. It's here rather than in the component so React
     * bundles only include it with the features that supply a
     * ProjectionNode. Vanilla bundles that use the projection node
     * (drag(), animateLayout()) include it too, as a class static
     * can't be tree-shaken.
     */
    static create(visualElement, props, initialPromotionConfig) {
      let prevProjection = visualElement.projection;
      if (prevProjection && !prevProjection.isMeasureOnly)
        return;
      let { layoutId, layout: layout2, drag: drag2, dragConstraints, layoutScroll, layoutRoot, layoutAnchor, layoutCrossfade } = props, projection = visualElement.projection = new this(visualElement.latestValues, props["data-framer-portal-id"] ? void 0 : getClosestProjectingNode(visualElement.parent));
      projection.setOptions({
        layoutId,
        layout: layout2,
        alwaysMeasureLayout: !!drag2 || dragConstraints && isRefObject(dragConstraints),
        visualElement,
        /**
         * TODO: Update options in an effect. This could be tricky as it'll be too late
         * to update by the time layout animations run.
         * We also need to fix this safeToRemove by linking it up to the one returned by usePresence,
         * ensuring it gets called if there's no potential layout animations.
         *
         */
        animationType: typeof layout2 == "string" ? layout2 : "both",
        initialPromotionConfig,
        crossfade: layoutCrossfade,
        layoutScroll,
        layoutRoot,
        layoutAnchor
      }), prevProjection?.isMeasureOnly && prevProjection.upgrade?.([projection]), visualElement.current && !projection.instance && projection.mount(visualElement.current);
      let lead = projection.getStack()?.lead;
      lead && !projection.root.isUpdateBlocked() && (lead.willUpdate(), lead.scheduleCheckAfterUnmount());
    }
    constructor(latestValues = {}, parent = defaultParent?.()) {
      this.id = id++, this.animationId = 0, this.animationCommitId = 0, this.children = /* @__PURE__ */ new Set(), this.options = {}, this.isTreeAnimating = !1, this.isAnimationBlocked = !1, this.isLayoutDirty = !1, this.isProjectionDirty = !1, this.isSharedProjectionDirty = !1, this.isTransformDirty = !1, this.updateManuallyBlocked = !1, this.updateBlockedByResize = !1, this.isUpdating = !1, this.isSVG = !1, this.needsReset = !1, this.shouldResetTransform = !1, this.hasCheckedOptimisedAppear = !1, this.treeScale = { x: 1, y: 1 }, this.eventHandlers = /* @__PURE__ */ new Map(), this.hasTreeAnimated = !1, this.updateScheduled = !1, this.scheduleUpdate = () => this.update(), this.projectionUpdateScheduled = !1, this.checkUpdateFailed = () => {
        this.isUpdating && (this.isUpdating = !1, this.clearAllSnapshots());
      }, this.updateProjection = () => {
        if (this.projectionUpdateScheduled = !1, this.nodes.forEach(propagateDirtyNodes), this.nodes.forEach(resolveTargetDelta), this.nodes.forEach(calcProjection), this.nodes.forEach(cleanDirtyNodes), layers = compositorLayers, this.nodes.forEach(countLayer), starting.length) {
          let { x, y } = this.scroll?.offset || { x: 0, y: 0 }, { innerWidth, innerHeight } = window, inView = starting.filter((node) => node.hasLayer = isInView(node, x, y, innerWidth, innerHeight));
          layers + inView.length > layerBudget() && inView.forEach((node) => node.hasLayer = !1), starting.length = 0;
        }
        statsBuffer.countProjection?.();
      }, this.resolvedRelativeTargetAt = 0, this.hasProjected = !1, this.written = {}, this.isVisible = !0, this.animationProgress = 0, this.sharedNodes = /* @__PURE__ */ new Map(), this.stacksChanged = 0, this.latestValues = latestValues, this.root = parent ? parent.root || parent : this, this.path = parent ? [...parent.path, parent] : [], this.parent = parent, this.depth = parent ? parent.depth + 1 : 0;
      for (let i = 0; i < this.path.length; i++)
        this.path[i].shouldResetTransform = !0;
      this.root === this && (this.nodes = new FlatTree());
    }
    addEventListener(name, handler) {
      return this.eventHandlers.has(name) || this.eventHandlers.set(name, new SubscriptionManager()), this.eventHandlers.get(name).add(handler);
    }
    notifyListeners(name, ...args) {
      this.eventHandlers.get(name)?.notify(...args);
    }
    hasListeners(name) {
      return this.eventHandlers.has(name);
    }
    /**
     * Lifecycles
     */
    mount(instance) {
      if (this.instance)
        return;
      this.isSVG = isSVGElement(instance) && !isSVGSVGElement(instance), this.instance = instance, this.written = {};
      let { layoutId, layout: layout2, visualElement } = this.options;
      if (visualElement && !visualElement.current && visualElement.mount(instance), this.inTree ? this.root.nodes.add(this) : joinTree(this), this.parent?.children.add(this), this.root.hasTreeAnimated && (layout2 || layoutId) && (this.isLayoutDirty = !0), attachResizeListener) {
        let cancelDelay, innerWidth = 0, resizeUnblockUpdate = () => this.root.updateBlockedByResize = !1;
        frame.read(() => {
          innerWidth = window.innerWidth;
        }), attachResizeListener(instance, () => {
          let newInnerWidth = window.innerWidth;
          newInnerWidth !== innerWidth && (innerWidth = newInnerWidth, this.root.updateBlockedByResize = !0, cancelDelay?.(), cancelDelay = delay(resizeUnblockUpdate, 250), globalProjectionState.hasAnimatedSinceResize && (globalProjectionState.hasAnimatedSinceResize = !1, this.nodes.forEach(finishAnimation)));
        });
      }
      layoutId && this.root.registerSharedNode(layoutId, this), this.addLayoutListener();
    }
    /**
     * Only register the layout animation handler if this node requires
     * layout animation. This is called on mount, and again whenever options
     * change, as `layout` or `layoutId` may be enabled after mount.
     */
    addLayoutListener() {
      let { layoutId, layout: layout2, visualElement, animate } = this.options;
      !this.instance || this.hasLayoutListener || animate === !1 || !visualElement || !(layoutId || layout2) || (this.hasLayoutListener = !0, this.addEventListener("didUpdate", ({ delta, hasLayoutChanged, hasRelativeLayoutChanged, layout: newLayout }) => {
        if (this.isAnimationBlocked) {
          this.target = void 0, this.relativeTarget = void 0;
          return;
        }
        let layoutTransition = this.options.transition || visualElement.getDefaultTransition() || defaultLayoutTransition, { onLayoutAnimationStart, onLayoutAnimationComplete } = visualElement.getProps(), hasTargetChanged = !this.targetLayout || !boxEqualsRounded(this.targetLayout, newLayout), hasOnlyRelativeTargetChanged = !hasLayoutChanged && hasRelativeLayoutChanged;
        if (this.options.layoutRoot || this.resumeFrom || hasOnlyRelativeTargetChanged || hasLayoutChanged && (hasTargetChanged || !this.currentAnimation)) {
          this.resumeFrom && (this.resumingFrom = this.resumeFrom, this.resumingFrom.resumingFrom = void 0);
          let animationOptions = {
            ...getValueTransition(layoutTransition, "layout"),
            onPlay: onLayoutAnimationStart,
            onComplete: onLayoutAnimationComplete
          };
          (visualElement.shouldReduceMotion || this.options.layoutRoot) && (animationOptions.delay = 0, animationOptions.type = !1), this.startAnimation(animationOptions), this.setAnimationOrigin(delta, hasOnlyRelativeTargetChanged, animationOptions.path);
        } else
          hasLayoutChanged || finishAnimation(this), this.isLead() && this.options.onExitComplete?.();
        this.targetLayout = newLayout;
      }));
    }
    unmount() {
      this.options.layoutId && this.willUpdate(!0, !0), this.root.nodes.remove(this), this.getStack()?.remove(this), this.parent?.children.delete(this), this.instance = void 0, this.eventHandlers.clear(), this.hasLayoutListener = !1, cancelFrame(this.updateProjection);
    }
    // only on the root
    blockUpdate() {
      this.updateManuallyBlocked = !0;
    }
    unblockUpdate() {
      this.updateManuallyBlocked = !1;
    }
    isUpdateBlocked() {
      return this.updateManuallyBlocked || this.updateBlockedByResize;
    }
    // Note: currently only running on root node
    startUpdate(isUnmount) {
      this.isUpdateBlocked() || (this.isUpdating = !0, this.pageBoxes = /* @__PURE__ */ new Map(), this.nodes?.forEach(resetSkewAndRotation), this.animationId++, isUnmount || this.nodes?.forEach(snapshotDragged));
    }
    getTransformTemplate() {
      let { visualElement } = this.options;
      return visualElement?.getProps().transformTemplate;
    }
    willUpdate(shouldNotifyListeners = !0, isUnmount) {
      if (this.root.hasTreeAnimated = !0, joinTree(this, !0), this.root.isUpdateBlocked()) {
        this.options.onExitComplete?.();
        return;
      }
      if (window.MotionCancelOptimisedAnimation && !this.hasCheckedOptimisedAppear && cancelTreeOptimisedTransformAnimations(this), !this.root.isUpdating && this.root.startUpdate(isUnmount), isUnmount && (this.root.pageBoxes = void 0), this.isLayoutDirty)
        return;
      demoteTransforms(this), this.isLayoutDirty = !0;
      for (let i = 0; i < this.path.length; i++) {
        let node = this.path[i];
        prepareAncestor(node), node.options.layoutRoot && node.willUpdate(!1), node.isAnimationBlocked && (node.dragSnapshot || (node.dragSnapshot = node.measure()), this.dragAncestor = node);
      }
      let { layoutId, layout: layout2 } = this.options;
      if (layoutId === void 0 && !layout2)
        return;
      let transformTemplate = this.getTransformTemplate();
      this.prevTransformTemplateValue = transformTemplate ? transformTemplate(this.latestValues, "") : void 0, this.updateSnapshot(), shouldNotifyListeners && this.notifyListeners("willUpdate");
    }
    update() {
      if (this.updateScheduled = !1, this.pageBoxes = void 0, this.isUpdateBlocked()) {
        let wasBlockedByResize = this.updateBlockedByResize;
        this.unblockUpdate(), this.updateBlockedByResize = !1, this.clearAllSnapshots(), wasBlockedByResize && this.nodes.forEach(forceLayoutMeasure), this.nodes.forEach(clearMeasurements);
        return;
      }
      if (this.animationId <= this.animationCommitId) {
        this.nodes.forEach(clearIsLayoutDirty);
        return;
      }
      this.animationCommitId = this.animationId, this.isUpdating ? (this.isUpdating = !1, this.nodes.forEach(ensureDraggedNodesSnapshotted), this.nodes.forEach(syncRelativeLayout), this.nodes.forEach(resetTransformStyle), this.pageBoxes = /* @__PURE__ */ new Map(), this.nodes.forEach(updateLayout), this.pageBoxes = void 0, this.nodes.forEach(notifyLayoutUpdate)) : this.nodes.forEach(clearIsLayoutDirty), this.clearAllSnapshots(), flushFrame();
    }
    didUpdate() {
      this.updateScheduled || (this.updateScheduled = !0, microtask.read(this.scheduleUpdate));
    }
    clearAllSnapshots() {
      this.pageBoxes = void 0, this.nodes.forEach(clearSnapshot), this.sharedNodes.forEach((stack, layoutId) => stack.members.length ? stack.removeLeadSnapshot() : this.sharedNodes.delete(layoutId) && this.stacksChanged++);
    }
    scheduleUpdateProjection() {
      this.projectionUpdateScheduled || (this.projectionUpdateScheduled = !0, frame.preRender(this.updateProjection, !1, !0));
    }
    scheduleCheckAfterUnmount() {
      frame.postRender(() => {
        this.isLayoutDirty ? this.root.didUpdate() : this.root.checkUpdateFailed();
      });
    }
    /**
     * Update measurements
     */
    updateSnapshot() {
      if (this.snapshot || !this.instance)
        return;
      let snapshot = this.measure(), { x, y } = snapshot.measuredBox;
      if (this.snapshot = calcLength(x) || calcLength(y) ? snapshot : void 0, this.snapshot) {
        let { visualElement } = this.options, isRunning = this.currentAnimation?.state === "running", edges = isRunning && this.animationEdges;
        isRunning && this.relativeTarget && (this.snapshot.relativeVelocity = this.relativeVelocity?.slice() || []);
        let value = this.motionValue, progress2 = edges && (value.current - value.prevFrameValue) / (value.updatedAt - value.prevUpdatedAt) || 0, velocity = [0, 1, 2, 3, 4, 5].map((i) => (i < 4 ? edges && (this.edgeValues ? this.edgeVelocity(i) : -edges[i] * progress2) : visualElement?.getValue(i < 5 ? "x" : "y")?.getVelocity()) || 0);
        velocity.some(Boolean) && (this.snapshot.velocity = velocity);
      }
    }
    updateLayout() {
      if (!this.instance || (this.updateScroll(), !(this.options.alwaysMeasureLayout && this.isLead()) && !this.isLayoutDirty))
        return;
      if (this.resumeFrom && !this.resumeFrom.instance)
        for (let i = 0; i < this.path.length; i++)
          this.path[i].updateScroll();
      let prevLayout = this.layout;
      this.layout = this.measure(!1), this.layoutCorrected || (this.layoutCorrected = createBox()), this.isLayoutDirty = !1, this.projectionDelta = void 0, this.notifyListeners("measure", this.layout.layoutBox);
      let { visualElement } = this.options;
      visualElement?.notify("LayoutMeasure", this.layout.layoutBox, prevLayout?.layoutBox);
    }
    updateScroll(phase = "measure") {
      let { scroll, instance } = this, { animationId } = this.root;
      if (this.options.layoutScroll && instance && !(scroll && scroll.animationId === animationId && scroll.phase === phase)) {
        let isRoot = checkIsScrollRoot(instance);
        this.scroll = {
          animationId,
          phase,
          isRoot,
          offset: measureScroll2(instance),
          wasRoot: scroll ? scroll.isRoot : isRoot
        };
      }
    }
    resetTransform() {
      if (!resetTransform)
        return;
      let isResetRequested = this.isLayoutDirty || this.shouldResetTransform || this.options.alwaysMeasureLayout;
      isResetRequested && demoteTransforms(this);
      let hasProjection = this.projectionDelta && !isDeltaZero(this.projectionDelta), transformTemplate = this.getTransformTemplate(), transformTemplateValue = transformTemplate ? transformTemplate(this.latestValues, "") : void 0, transformTemplateHasChanged = transformTemplateValue !== this.prevTransformTemplateValue;
      isResetRequested && this.instance && (hasProjection || hasTransform(this.latestValues) || transformTemplateHasChanged) && (resetTransform(this.instance, transformTemplateValue), this.shouldResetTransform = !1, this.scheduleRender());
    }
    measure(removeTransform = !0) {
      let pageBox = this.measurePageBox(), layoutBox = this.removeElementScroll(pageBox);
      return removeTransform && (layoutBox = this.removeTransform(layoutBox)), roundBox(layoutBox), {
        animationId: this.root.animationId,
        measuredBox: pageBox,
        layoutBox,
        latestValues: {},
        source: this.id
      };
    }
    measurePageBox() {
      let { visualElement } = this.options;
      if (!visualElement)
        return createBox();
      let box = visualElement.measureViewportBox();
      if (!(this.scroll?.wasRoot || this.path.some(checkNodeWasScrollRoot))) {
        let { scroll } = this.root;
        scroll && (translateAxis(box.x, scroll.offset.x), translateAxis(box.y, scroll.offset.y));
      }
      return box;
    }
    removeElementScroll(box) {
      let boxWithoutScroll = createBox();
      if (copyBoxInto(boxWithoutScroll, box), this.scroll?.wasRoot)
        return boxWithoutScroll;
      for (let i = 0; i < this.path.length; i++) {
        let node = this.path[i], { scroll, options } = node;
        node !== this.root && scroll && options.layoutScroll && (scroll.wasRoot && copyBoxInto(boxWithoutScroll, box), translateAxis(boxWithoutScroll.x, scroll.offset.x), translateAxis(boxWithoutScroll.y, scroll.offset.y));
      }
      return boxWithoutScroll;
    }
    applyTransform(box, transformOnly = !1, output, skipOwnTransform, start = 0) {
      let withTransforms = output || createBox();
      copyBoxInto(withTransforms, box);
      for (let i = start; i < this.path.length; i++) {
        let node = this.path[i];
        !transformOnly && node.options.layoutScroll && node.scroll && node !== node.root && (translateAxis(withTransforms.x, -node.scroll.offset.x), translateAxis(withTransforms.y, -node.scroll.offset.y)), hasTransform(node.latestValues) && transformBox(withTransforms, node.latestValues, node.layout?.layoutBox);
      }
      return !skipOwnTransform && hasTransform(this.latestValues) && transformBox(withTransforms, this.latestValues, this.layout?.layoutBox), withTransforms;
    }
    removeTransform(box) {
      let boxWithoutTransform = createBox();
      copyBoxInto(boxWithoutTransform, box);
      for (let i = 0; i < this.path.length; i++) {
        let node = this.path[i];
        if (!hasTransform(node.latestValues))
          continue;
        let sourceBox;
        if (node.instance) {
          hasScale(node.latestValues) && node.updateSnapshot();
          let { pageBoxes } = this.root;
          sourceBox = pageBoxes?.get(node), sourceBox || (sourceBox = createBox(), copyBoxInto(sourceBox, node.measurePageBox()), pageBoxes?.set(node, sourceBox));
        }
        removeBoxTransforms(boxWithoutTransform, node.latestValues, node.snapshot?.layoutBox, sourceBox);
      }
      return hasTransform(this.latestValues) && removeBoxTransforms(boxWithoutTransform, this.latestValues), boxWithoutTransform;
    }
    setTargetDelta(delta) {
      this.targetDelta = delta, this.root.scheduleUpdateProjection(), this.isProjectionDirty = !0;
    }
    setOptions(options) {
      this.options = { ...this.options, ...options }, this.addLayoutListener(), joinTree(this);
    }
    clearMeasurements() {
      this.scroll = void 0, this.layout = void 0, this.snapshot = void 0, this.prevTransformTemplateValue = void 0, this.targetDelta = void 0, this.target = void 0, this.isLayoutDirty = !1;
    }
    forceRelativeParentToResolveTarget() {
      let { relativeParent } = this;
      relativeParent && relativeParent.resolvedRelativeTargetAt !== frameData.timestamp && relativeParent.resolveTargetDelta(!0);
    }
    resolveTargetDelta(forceRecalculation = !1) {
      let lead = this.getLead();
      this.isProjectionDirty || (this.isProjectionDirty = lead.isProjectionDirty), this.isTransformDirty || (this.isTransformDirty = lead.isTransformDirty), this.isSharedProjectionDirty || (this.isSharedProjectionDirty = lead.isSharedProjectionDirty);
      let isShared = !!this.resumingFrom || this !== lead;
      if (!(forceRecalculation || isShared && this.isSharedProjectionDirty || this.isProjectionDirty || this.parent?.isProjectionDirty || this.attemptToResolveRelativeTarget || this.root.updateBlockedByResize))
        return;
      let { layout: layout2, layoutId } = this.options;
      if (!this.layout || !(layout2 || layoutId))
        return;
      this.resolvedRelativeTargetAt = frameData.timestamp;
      let relativeParent = this.getClosestProjectingParent();
      !this.targetDelta && !this.relativeTarget && (this.options.layoutAnchor !== !1 && relativeParent?.layout ? this.createRelativeTarget(relativeParent, this.layout.layoutBox, relativeParent.layout.layoutBox) : this.removeRelativeTarget()), !(!this.relativeTarget && !this.targetDelta) && (this.target || (this.target = createBox(), this.targetWithTransforms = createBox()), this.relativeTarget && this.relativeTargetOrigin && this.relativeParent?.target ? (this.forceRelativeParentToResolveTarget(), calcRelativeBox(this.target, this.relativeTarget, this.relativeParent.target, this.options.layoutAnchor || void 0)) : this.targetDelta ? (this.resumingFrom ? this.applyTransform(this.layout.layoutBox, !1, this.target, !0) : copyBoxInto(this.target, this.layout.layoutBox), applyBoxDelta(this.target, this.targetDelta)) : copyBoxInto(this.target, this.layout.layoutBox), this.attemptToResolveRelativeTarget && (this.attemptToResolveRelativeTarget = !1, this.options.layoutAnchor !== !1 && relativeParent && (!relativeParent.resumingFrom == !this.resumingFrom || /**
       * Shared layout animations within a layoutRoot
       * animate relative to it.
       */
      relativeParent.options.layoutRoot && !relativeParent.resumingFrom) && !relativeParent.options.layoutScroll && relativeParent.target && this.animationProgress !== 1 ? this.createRelativeTarget(relativeParent, this.target, relativeParent.target) : this.relativeParent = this.relativeTarget = void 0), statsBuffer.countProjection?.(1));
    }
    getClosestProjectingParent() {
      if (!(!this.parent || hasScale(this.parent.latestValues) || has2DTranslate(this.parent.latestValues)))
        return this.parent.isProjecting() ? this.parent : this.parent.getClosestProjectingParent();
    }
    isProjecting() {
      return !!((this.relativeTarget || this.targetDelta || this.options.layoutRoot) && this.layout);
    }
    createRelativeTarget(relativeParent, layout2, parentLayout) {
      this.relativeParent = relativeParent, this.forceRelativeParentToResolveTarget(), this.relativeTarget = createBox(), this.relativeTargetOrigin = createBox(), calcRelativePosition(this.relativeTargetOrigin, layout2, parentLayout, this.options.layoutAnchor || void 0), copyBoxInto(this.relativeTarget, this.relativeTargetOrigin);
    }
    removeRelativeTarget() {
      this.relativeParent = this.relativeTarget = void 0;
    }
    /**
     * Before its element's node flushes: queue the keys the projection
     * can write over, if only the projection asked for the flush. If
     * anything else will be written to the element, forget what was
     * last written, so it's all written again.
     */
    prepareFlush(node) {
      node.isProjectionPending && (node.isProjectionPending = !1, node.isAllPending || node.queueAll(isProjectionStyle)), (node.numPending || node.isAllPending) && (this.written = {});
    }
    calcProjection() {
      let lead = this.getLead(), isShared = !!this.resumingFrom || this !== lead;
      if (!(this.isProjectionDirty || this.parent?.isProjectionDirty || isShared && (this.isSharedProjectionDirty || this.isTransformDirty) || this.resolvedRelativeTargetAt === frameData.timestamp))
        return;
      let { layout: layout2, layoutId } = this.options;
      if (this.isTreeAnimating = !!(this.parent?.isTreeAnimating || this.currentAnimation || this.pendingAnimation), this.isTreeAnimating || (this.targetDelta = this.relativeTarget = void 0), !this.layout || !(layout2 || layoutId))
        return;
      copyBoxInto(this.layoutCorrected, this.layout.layoutBox);
      let prevTreeScaleX = this.treeScale.x, prevTreeScaleY = this.treeScale.y;
      applyTreeDeltas(this.layoutCorrected, this.treeScale, this.path, isShared && (lead.relativeTarget && !lead.relativeParent.resumingFrom ? lead.relativeParent : !0)), lead.layout && !lead.target && (this.treeScale.x !== 1 || this.treeScale.y !== 1) && (lead.target = lead.layout.layoutBox, lead.targetWithTransforms = createBox());
      let { target } = lead;
      if (!target) {
        this.prevProjectionDelta && (this.createProjectionDeltas(), this.scheduleRender());
        return;
      }
      !this.projectionDelta || !this.prevProjectionDelta ? this.createProjectionDeltas() : (copyAxisDeltaInto(this.prevProjectionDelta.x, this.projectionDelta.x), copyAxisDeltaInto(this.prevProjectionDelta.y, this.projectionDelta.y)), calcBoxDelta(this.projectionDelta, this.layoutCorrected, target, this.latestValues), (this.treeScale.x !== prevTreeScaleX || this.treeScale.y !== prevTreeScaleY || !axisDeltaEquals(this.projectionDelta.x, this.prevProjectionDelta.x) || !axisDeltaEquals(this.projectionDelta.y, this.prevProjectionDelta.y)) && (this.hasProjected = !0, this.scheduleRender(), this.notifyListeners("projectionUpdate", target)), statsBuffer.countProjection?.(2);
    }
    hide() {
      this.isVisible = !1;
    }
    show() {
      this.isVisible = !0;
    }
    scheduleRender(notifyAll = !0) {
      let ve = this.options.visualElement;
      ve?.current && (ve.isProjectionPending = !0, ve.requestFlush()), notifyAll && this.getStack()?.scheduleRender(), this.resumingFrom && !this.resumingFrom.instance && (this.resumingFrom = void 0);
    }
    createProjectionDeltas() {
      this.prevProjectionDelta = createDelta(), this.projectionDelta = createDelta(), this.projectionDeltaWithTransform = createDelta();
    }
    setAnimationOrigin(delta, hasOnlyRelativeTargetChanged = !1, pathFn) {
      let snapshot = this.snapshot, snapshotLatestValues = snapshot ? snapshot.latestValues : {}, mixedValues = { ...this.latestValues }, targetDelta = createDelta();
      this.relativeParent?.options.layoutRoot || (this.relativeTarget = this.relativeTargetOrigin = void 0), this.attemptToResolveRelativeTarget = !hasOnlyRelativeTargetChanged;
      let relativeLayout = createBox(), isSharedLayoutAnimation = snapshot?.source !== this.layout?.source, stack = this.getStack(), isOnlyMember = !stack || stack.members.length <= 1, shouldCrossfadeOpacity = isSharedLayoutAnimation && !isOnlyMember && this.options.crossfade !== !1 && !this.path.some(hasOpacityCrossfade);
      this.animationProgress = 0;
      let prevRelativeTarget, interpolate2 = pathFn?.interpolateProjection(delta), box = this.layout?.layoutBox, edges = box && [box.x.min, box.x.max, box.y.min, box.y.max].map((edge, i) => {
        let { translate, scale: scale2, originPoint } = delta[i < 2 ? "x" : "y"];
        return (edge - originPoint) * (scale2 - 1) + translate;
      });
      edges?.every(isFinite) || (edges = void 0), this.animationEdges = edges, this.edgeValues = this.startVelocity = this.impulse = this.relativeVelocity = this.relativeStart = void 0;
      let velocity = snapshot?.velocity, relative = snapshot?.relativeVelocity || velocity;
      if (relative?.slice(0, 4).some(Boolean) && this.getClosestProjectingParent() && (this.relativeStart = relative), velocity && edges) {
        let v = velocity.slice(0, 4).map((edge, i) => edge + (isSharedLayoutAnimation ? velocity[4 + (i >> 1)] : 0));
        v.some(Boolean) && (this.startVelocity = interpolate2 ? pointToProgressVelocity(delta.x.translate, delta.y.translate, { x: (v[0] + v[1]) / 2, y: (v[2] + v[3]) / 2 }) : v);
      }
      this.mixTargetDelta = (latest) => {
        let progress2 = latest / 1e3, point = interpolate2?.(progress2), values = this.edgeValues;
        for (let i = 0; i < 2; i++) {
          let axis = i ? "y" : "x";
          values ? edgesToDelta(targetDelta[axis], delta[axis], this.layout.layoutBox[axis], values[i * 2], values[i * 2 + 1]) : mixAxisDeltaLinear(targetDelta[axis], delta[axis], progress2);
        }
        if (point && (targetDelta.x.translate = point.x, targetDelta.y.translate = point.y), this.setTargetDelta(targetDelta), this.relativeTarget && this.relativeTargetOrigin && this.layout && this.relativeParent?.layout) {
          calcRelativePosition(relativeLayout, this.layout.layoutBox, this.relativeParent.layout.layoutBox, this.options.layoutAnchor || void 0);
          let from = this.relativeTargetOrigin, to = relativeLayout;
          if (mixBox(this.relativeTarget, from, to, progress2), this.isSpringLayout) {
            let box2 = this.relativeTarget, impulse = this.impulse || 0, start = this.relativeStart, now2 = time.now(), dt = (now2 - this.relativeTime) / 1e3;
            this.relativeTime = now2;
            let speeds = this.relativeVelocity || (this.relativeVelocity = [0, 0, 0, 0]);
            for (let i = 0; i < 4; i++) {
              let axis = i < 2 ? "x" : "y", edge = i & 1 ? "max" : "min";
              start && (box2[axis][edge] += start[i] * impulse), prevRelativeTarget && dt > 0 && (speeds[i] = (box2[axis][edge] - prevRelativeTarget[axis][edge]) / dt);
            }
          }
          prevRelativeTarget && boxEquals(this.relativeTarget, prevRelativeTarget) && (this.isProjectionDirty = !1), prevRelativeTarget || (prevRelativeTarget = createBox()), copyBoxInto(prevRelativeTarget, this.relativeTarget);
        }
        isSharedLayoutAnimation && (this.animationValues = mixedValues, mixValues(mixedValues, snapshotLatestValues, this.latestValues, progress2, shouldCrossfadeOpacity, isOnlyMember)), point?.rotate !== void 0 && (this.animationValues || (this.animationValues = mixedValues), this.animationValues.pathRotation = point.rotate), this.animationValues && this.scheduleRender(), this.animationProgress = progress2;
      }, this.mixTargetDelta(this.options.layoutRoot ? 1e3 : 0);
    }
    startAnimation(options) {
      this.notifyListeners("animationStart");
      let isSpring = this.isSpringLayout = options.type === "spring", { transition: clockKey } = this.options;
      this.currentAnimation?.stop(), this.resumingFrom?.currentAnimation?.stop(), this.resumingFrom && (this.resumingFrom.edgeValues = void 0), this.pendingAnimation && cancelFrame(this.pendingAnimation), this.pendingAnimation = frame.update(() => {
        globalProjectionState.hasAnimatedSinceResize = !0, this.motionValue || (this.motionValue = motionValue(0)), this.motionValue.jump(0, !1);
        let velocity = this.startVelocity;
        this.startVelocity = void 0;
        let transition = options, mainVelocity = 0;
        if (isSpring) {
          if (options.mass === "auto") {
            let box = this.layout?.layoutBox;
            transition = resolveAutoMass(options, box && Math.sqrt(calcLength(box.x) * calcLength(box.y)));
          }
          let relative = this.relativeStart;
          if ((velocity || relative) && !options.repeat)
            if (typeof velocity == "number")
              mainVelocity = velocity;
            else {
              let edges = velocity && this.animationEdges;
              transition = {
                ...transition,
                type: (o) => {
                  let springs = [
                    o.velocity,
                    ...velocity || []
                  ].map((v, i) => spring({
                    ...o,
                    keyframes: i ? [edges[i - 1], 0] : o.keyframes,
                    velocity: v
                  })), count = springs.length;
                  relative && springs.push(spring({
                    ...o,
                    keyframes: [0, 0],
                    velocity: 1e3,
                    restDelta: 0.5,
                    restSpeed: 5
                  }));
                  let time2 = 0, values = [], generator = {
                    calculatedDuration: null,
                    next: (t) => {
                      time2 = t;
                      let state = springs[0].next(t), done = state.done;
                      for (let i = 1; i < springs.length; i++) {
                        let { value, done: rest } = springs[i].next(t);
                        i < count ? values[i - 1] = value : this.impulse = value / 1e3, done = done && rest;
                      }
                      return edges && (this.edgeValues = values), state.done = done, state;
                    }
                  };
                  return generator.calculatedDuration = calcGeneratorDuration(generator), generator.next(0), this.edgeVelocity = (i) => springs[i + 1].velocity(time2), generator;
                }
              };
            }
        }
        this.motionValue.run(startValueAnimation(getLayoutClock(clockKey), "", this.motionValue, [0, 1e3], {
          ...transition,
          velocity: mainVelocity,
          isSync: !0,
          onUpdate: (latest) => {
            this.mixTargetDelta(latest), options.onUpdate && options.onUpdate(latest);
          },
          onComplete: () => {
            options.onComplete && options.onComplete(), this.completeAnimation();
          }
        })), this.currentAnimation = this.motionValue.animation, notifyLayoutAnimationStart(this.currentAnimation, this), this.resumingFrom && (this.resumingFrom.currentAnimation = this.currentAnimation), this.pendingAnimation = void 0;
      });
    }
    completeAnimation() {
      this.resumingFrom && (this.resumingFrom.currentAnimation = void 0, this.resumingFrom.preserveOpacity = void 0), this.getStack()?.exitAnimationComplete(), this.resumingFrom = this.currentAnimation = this.animationValues = this.edgeValues = this.edgeVelocity = this.impulse = void 0, this.notifyListeners("animationComplete");
    }
    finishAnimation() {
      this.currentAnimation && (this.edgeValues = this.impulse = void 0, this.mixTargetDelta?.(animationTarget), this.currentAnimation.stop()), this.completeAnimation();
    }
    applyTransformsToTarget() {
      let lead = this.getLead(), { targetWithTransforms, layout: layout2, latestValues } = lead, { target } = lead;
      if (!(!targetWithTransforms || !target || !layout2)) {
        if (this !== lead && this.layout && shouldAnimatePositionOnly(this.options.animationType, this.layout.layoutBox, layout2.layoutBox)) {
          let { layoutBox } = this.layout, leadTarget = target;
          target = this.target || createBox(), alignAxis(target.x, leadTarget.x, layoutBox.x), alignAxis(target.y, leadTarget.y, layoutBox.y);
        }
        copyBoxInto(targetWithTransforms, target), transformBox(targetWithTransforms, latestValues), calcBoxDelta(this.projectionDeltaWithTransform, this.layoutCorrected, targetWithTransforms, latestValues);
      }
    }
    registerSharedNode(layoutId, node) {
      this.sharedNodes.has(layoutId) || (this.sharedNodes.set(layoutId, new NodeStack()), this.stacksChanged++), this.sharedNodes.get(layoutId).add(node);
      let config = node.options.initialPromotionConfig;
      node.promote({
        transition: config?.transition,
        preserveFollowOpacity: config?.shouldPreserveFollowOpacity ? config.shouldPreserveFollowOpacity(node) : void 0
      });
    }
    isLead() {
      let stack = this.getStack();
      return stack ? stack.lead === this : !0;
    }
    getLead() {
      return this.getStack()?.lead || this;
    }
    getPrevLead() {
      return this.getStack()?.prevLead;
    }
    getStack() {
      let { layoutId } = this.options;
      if (!layoutId)
        return;
      let { root: root2 } = this, key = root2.stacksChanged + ":" + layoutId;
      return this.stackFor !== key && (this.stack = root2.sharedNodes.get(layoutId), this.stackFor = key), this.stack;
    }
    promote({ needsReset, transition, preserveFollowOpacity } = {}) {
      this.getStack()?.promote(this, preserveFollowOpacity), needsReset && (this.projectionDelta = void 0, this.needsReset = !0), transition && this.setOptions({ transition });
    }
    relegate() {
      return this.getStack()?.relegate(this) || !1;
    }
    resetSkewAndRotation() {
      let { visualElement } = this.options;
      if (!visualElement)
        return;
      let { latestValues } = visualElement;
      if (!hasDistortingTransform(latestValues))
        return;
      let resetValues = {};
      ["z", "skew", "skewZ", ...angleTransforms].forEach((key) => {
        latestValues[key] && (resetValues[key] = latestValues[key], visualElement.setStaticValue(key, 0), this.animationValues && (this.animationValues[key] = 0));
      }), visualElement.render();
      for (let key in resetValues)
        visualElement.setStaticValue(key, resetValues[key]), this.animationValues && (this.animationValues[key] = resetValues[key]);
      visualElement.scheduleRender();
    }
    applyProjectionStyles(targetStyle, styleProp) {
      if (!this.instance || this.isSVG)
        return;
      let { written } = this, write = (key, value) => {
        written[key] !== value && (targetStyle[key] = written[key] = value);
      }, lead = this.getLead(), setLayer = (isLayer) => {
        (isLayer || this.wroteLayer) && !styleProp?.willChange && !this.latestValues.willChange && (this.wroteLayer = isLayer, write("willChange", isLayer ? "transform" : ""));
      };
      if (!this.isVisible && lead !== this) {
        write("visibility", "hidden"), setLayer();
        return;
      }
      let transformTemplate = this.getTransformTemplate();
      if (this.needsReset) {
        this.needsReset = !1, write("visibility", ""), write("opacity", ""), write("pointerEvents", resolveMotionValue(styleProp?.pointerEvents) || ""), targetStyle.transform = transformTemplate ? transformTemplate(this.latestValues, "") : "none", setLayer();
        return;
      }
      if (!this.projectionDelta || !this.layout || !lead.target) {
        (this.options.layoutId || this.needsShow) && (this.needsShow = !1, write("visibility", ""), write("opacity", this.latestValues.opacity !== void 0 ? this.latestValues.opacity : 1), write("pointerEvents", resolveMotionValue(styleProp?.pointerEvents) || "")), this.hasProjected && !hasTransform(this.latestValues) && (targetStyle.transform = transformTemplate ? transformTemplate({}, "") : "none", this.hasProjected = !1), setLayer();
        return;
      }
      write("visibility", "");
      let valuesToRender = lead.animationValues || lead.latestValues, delta = lead !== this || hasScale(this.latestValues) || has2DTranslate(this.latestValues) ? (this.applyTransformsToTarget(), this.projectionDeltaWithTransform) : this.projectionDelta, transform = buildProjectionTransform(delta, this.treeScale, valuesToRender);
      setLayer(transform !== "none" && this.hasLayer), transformTemplate && (transform = transformTemplate(valuesToRender, transform)), targetStyle.transform = transform;
      let { x, y } = this.projectionDelta;
      write("transformOrigin", `${x.origin * 100}% ${y.origin * 100}% 0`), write("opacity", lead.animationValues ? (
        /**
         * If the lead component is animating, assign this either
         * the entering/leaving opacity.
         */
        lead === this ? valuesToRender.opacity ?? this.latestValues.opacity ?? 1 : this.preserveOpacity ? this.latestValues.opacity : valuesToRender.opacityExit
      ) : (
        /**
        * Or we're not animating at all, set the lead component to
        * its layout opacity and other components to hidden.
        */
        lead === this ? valuesToRender.opacity !== void 0 ? valuesToRender.opacity : "" : valuesToRender.opacityExit !== void 0 ? valuesToRender.opacityExit : 0
      ));
      for (let key in scaleCorrectors) {
        if (valuesToRender[key] === void 0)
          continue;
        let { correct, applyTo, isCSSVariable } = scaleCorrectors[key], corrected = transform === "none" ? valuesToRender[key] : correct(valuesToRender[key], lead);
        if (applyTo) {
          let num = applyTo.length;
          for (let i = 0; i < num; i++)
            targetStyle[applyTo[i]] = corrected;
        } else
          isCSSVariable ? targetStyle.setProperty(key, corrected) : targetStyle[key] = corrected;
      }
      this.options.layoutId && write("pointerEvents", lead === this ? resolveMotionValue(styleProp?.pointerEvents) || "" : "none");
    }
    clearSnapshot() {
      this.resumeFrom = this.snapshot = this.dragSnapshot = this.dragAncestor = void 0;
    }
    // Only run on root
    resetTree() {
      this.root.nodes.forEach((node) => node.currentAnimation?.stop()), this.root.nodes.forEach(clearMeasurements), this.root.sharedNodes.clear(), this.root.stacksChanged++;
    }
  };
}
function joinTree(node, force) {
  let { options } = node;
  !node.inTree && (force || options.layout || options.layoutId || options.alwaysMeasureLayout || !node.parent || options.visualElement?.getProps().onBeforeLayoutMeasure) && (node.inTree = !0, node.parent && joinTree(node.parent, !0), node.instance && (node.root.nodes.add(node), force && node.root.isUpdating && node.resetSkewAndRotation()));
}
function updateLayout(node) {
  node.updateLayout(), followDraggedAncestor(node);
}
function notifyLayoutUpdate(node) {
  let snapshot = node.resumeFrom?.snapshot || node.snapshot;
  if (node.isLead() && node.layout && snapshot && node.hasListeners("didUpdate")) {
    let { layoutBox: layout2, measuredBox: measuredLayout } = node.layout, { animationType } = node.options, isShared = snapshot.source !== node.layout.source, resizeSnapshot = (box, to) => {
      if (animationType === "size")
        eachAxis((axis) => {
          let length = calcLength(box[axis]);
          box[axis].min = to[axis].min, box[axis].max = box[axis].min + length;
        });
      else if (animationType === "x" || animationType === "y") {
        let snapAxis = animationType === "x" ? "y" : "x";
        copyAxisInto(box[snapAxis], to[snapAxis]);
      } else shouldAnimatePositionOnly(animationType, snapshot.layoutBox, layout2) && eachAxis((axis) => {
        let length = calcLength(to[axis]);
        box[axis].max = box[axis].min + length, node.relativeTarget && !node.currentAnimation && (node.isProjectionDirty = !0, node.relativeTarget[axis].max = node.relativeTarget[axis].min + length);
      });
    }, snapshotBox = isShared ? snapshot.measuredBox : snapshot.layoutBox;
    resizeSnapshot(snapshotBox, layout2);
    let layoutDelta = createDelta();
    calcBoxDelta(layoutDelta, layout2, snapshot.layoutBox);
    let visualDelta = createDelta();
    calcBoxDelta(visualDelta, isShared ? node.applyTransform(measuredLayout, !0) : layout2, snapshotBox);
    let hasLayoutChanged = !isDeltaZero(layoutDelta), hasRelativeLayoutChanged = !1, relativeParent = node.getClosestProjectingParent();
    if ((!isShared || relativeParent?.options.layoutRoot && node.resumeFrom?.path.includes(relativeParent)) && relativeParent && !relativeParent.resumeFrom) {
      let { snapshot: parentSnapshot, layout: parentLayout } = relativeParent;
      if (parentSnapshot && parentLayout) {
        let anchor2 = node.options.layoutAnchor || void 0, relativeSnapshot = createBox();
        calcRelativePosition(relativeSnapshot, isShared ? node.resumeFrom.applyTransform(snapshot.layoutBox, !0, void 0, !0, relativeParent.depth + 1) : snapshot.layoutBox, parentSnapshot.layoutBox, anchor2);
        let relativeLayout = createBox();
        calcRelativePosition(relativeLayout, layout2, parentLayout.layoutBox, anchor2), isShared && resizeSnapshot(relativeSnapshot, relativeLayout), boxEqualsRounded(relativeSnapshot, relativeLayout) || (hasRelativeLayoutChanged = !0), relativeParent.options.layoutRoot && (node.relativeTarget = relativeLayout, node.relativeTargetOrigin = relativeSnapshot, node.relativeParent = relativeParent);
      }
    }
    node.notifyListeners("didUpdate", {
      layout: layout2,
      snapshot,
      delta: visualDelta,
      layoutDelta,
      hasLayoutChanged,
      hasRelativeLayoutChanged
    });
  } else node.isLead() && node.options.onExitComplete?.();
  node.options.transition = void 0;
}
function propagateDirtyNodes(node) {
  statsBuffer.countProjection?.(0), node.parent && (node.isProjecting() || (node.isProjectionDirty = node.parent.isProjectionDirty), node.isSharedProjectionDirty || (node.isSharedProjectionDirty = !!(node.isProjectionDirty || node.parent.isProjectionDirty || node.parent.isSharedProjectionDirty)), node.isTransformDirty || (node.isTransformDirty = node.parent.isTransformDirty));
}
function cleanDirtyNodes(node) {
  node.isProjectionDirty = node.isSharedProjectionDirty = node.isTransformDirty = !1;
}
function clearSnapshot(node) {
  node.clearSnapshot();
}
function clearMeasurements(node) {
  node.clearMeasurements();
}
function forceLayoutMeasure(node) {
  node.isLayoutDirty = !0, node.updateLayout();
}
function clearIsLayoutDirty(node) {
  node.isLayoutDirty = !1;
}
function followDraggedAncestor(node) {
  let { snapshot, dragAncestor } = node, to = dragAncestor?.isAnimationBlocked && dragAncestor.layout;
  if (!snapshot || !to || node.resumeFrom || node.isAnimationBlocked)
    return;
  let from = dragAncestor.dragSnapshot;
  eachAxis((axis) => translateAxis(snapshot.layoutBox[axis], to.layoutBox[axis].min - from.layoutBox[axis].min));
}
function prepareAncestor(node) {
  node.shouldResetTransform = !0, demoteTransforms(node), (typeof node.latestValues.x == "string" || typeof node.latestValues.y == "string") && (node.isLayoutDirty = !0), node.updateScroll("snapshot");
}
function snapshotDragged(node) {
  node.isAnimationBlocked && node.layout && (node.path.forEach(prepareAncestor), demoteTransforms(node), node.dragSnapshot = node.measure());
}
function ensureDraggedNodesSnapshotted(node) {
  node.isAnimationBlocked && node.layout && !node.isLayoutDirty && (node.snapshot = node.dragSnapshot || node.layout, node.isLayoutDirty = !0);
}
function syncRelativeLayout(node) {
  node.relativeTarget && node.relativeParent?.isLayoutDirty && (node.currentAnimation ? node.isLayoutDirty = !0 : (node.targetDelta = void 0, node.removeRelativeTarget()));
}
function resetTransformStyle(node) {
  let { visualElement } = node.options;
  visualElement?.getProps().onBeforeLayoutMeasure && visualElement.notify("BeforeLayoutMeasure"), node.resetTransform();
}
function finishAnimation(node) {
  node.finishAnimation(), node.targetDelta = node.relativeTarget = node.target = void 0, node.isProjectionDirty = !0;
}
function resolveTargetDelta(node) {
  node.resolveTargetDelta();
}
function calcProjection(node) {
  node.calcProjection();
}
function resetSkewAndRotation(node) {
  node.resetSkewAndRotation();
}
function edgesToDelta(output, delta, layout2, min, max) {
  let length = layout2.max - layout2.min, scale2 = length ? Math.max(0, (length + max - min) / length) : 1, origin = output.originPoint = delta.originPoint;
  output.origin = delta.origin, output.scale = scale2, output.translate = layout2.min + min - (origin + (layout2.min - origin) * scale2);
}
function mixAxisDeltaLinear(output, delta, p) {
  output.translate = mixNumber(delta.translate, 0, p), output.scale = mixNumber(delta.scale, 1, p), output.origin = delta.origin, output.originPoint = delta.originPoint;
}
function mixAxis(output, from, to, p) {
  output.min = mixNumber(from.min, to.min, p), output.max = mixNumber(from.max, to.max, p);
}
function mixBox(output, from, to, p) {
  mixAxis(output.x, from.x, to.x, p), mixAxis(output.y, from.y, to.y, p);
}
function getLayoutClock(key) {
  clocks || (clocks = /* @__PURE__ */ new Map(), frame.update(startLayoutClocks, !1, !0));
  let ref = clocks.get(key);
  return ref || clocks.set(key, ref = {}), ref;
}
function startLayoutClocks() {
  let started = clocks;
  clocks = void 0, started.forEach((ref) => ref.animation?.start());
}
function hasOpacityCrossfade(node) {
  return node.animationValues?.opacityExit !== void 0;
}
function alignAxis(output, from, layout2) {
  output.max = calcLength(layout2) + (output.min = from.min);
}
function shouldAnimatePositionOnly(animationType, snapshot, layout2) {
  return animationType === "position" || animationType === "preserve-aspect" && !isNear(aspectRatio(snapshot), aspectRatio(layout2), 0.2);
}
function checkNodeWasScrollRoot(node) {
  return node !== node.root && node.scroll?.wasRoot;
}
var animationTarget, layerBudget, layers, starting, isCorrecting, repaints, countLayer, hasOwnSpace, isAxisInView, isInView, id, demoteTransforms, isProjectionStyle, clocks, defaultLayoutTransition, init_create_projection_node = __esm({
  "node_modules/motion-dom/dist/es/projection/node/create-projection-node.mjs"() {
    init_es();
    init_multi_value();
    init_spring();
    init_calc_duration();
    init_notify_inspector();
    init_get_appear_id();
    init_get_value_transition();
    init_flush_frame();
    init_microtask();
    init_sync_time();
    init_keys_transform();
    init_scale_correction();
    init_buffer();
    init_delay();
    init_is_ref_object();
    init_is_svg_element();
    init_is_svg_svg_element();
    init_number();
    init_value();
    init_resolve_motion_value();
    init_mix_values();
    init_layout_velocity();
    init_groups();
    init_copy();
    init_delta_apply();
    init_delta_calc();
    init_delta_remove();
    init_round();
    init_models();
    init_utils2();
    init_stack();
    init_default_scale_correctors();
    init_transform2();
    init_each_axis();
    init_flat_tree();
    init_has_transform();
    init_state();
    init_registry();
    init_frame();
    init_frame_data();
    animationTarget = 1e3, layerBudget = () => window.matchMedia?.("(pointer: coarse)").matches ? 100 : 300, layers = 0, starting = [], isCorrecting = (node) => {
      let { projectionDelta, treeScale } = node;
      if (projectionDelta.x.scale * treeScale.x !== 1 || projectionDelta.y.scale * treeScale.y !== 1) {
        let values = node.animationValues || node.latestValues;
        for (let key in scaleCorrectors)
          if (values[key] !== void 0)
            return !0;
      }
    }, repaints = (node) => isCorrecting(node) || isRepainting(node.instance), countLayer = (node) => {
      let { projectionDelta, treeScale } = node;
      (node.relativeTarget || node.targetDelta) && node.layout && projectionDelta ? node.hasLayer ? repaints(node) ? node.hasLayer = !1 : layers++ : node.hasLayer === void 0 && (!isDeltaZero(projectionDelta) || treeScale.x !== 1 || treeScale.y !== 1) && (repaints(node) ? node.hasLayer = !1 : starting.push(node)) : node.hasLayer = void 0;
    }, hasOwnSpace = (node) => !!(node.scroll?.wasRoot || node.options.layoutScroll || hasTransform(node.latestValues)), isAxisInView = (from, to, scroll, size) => Math.max(from.max, to.max) > scroll - size && Math.min(from.min, to.min) < scroll + size * 2, isInView = (node, x, y, width, height) => !node.target || hasOwnSpace(node) || node.path.some((ancestor, i) => !!i && hasOwnSpace(ancestor)) || isAxisInView(node.target.x, node.layout.layoutBox.x, x, width) && isAxisInView(node.target.y, node.layout.layoutBox.y, y, height), id = 0, demoteTransforms = (node) => node.instance && transformGroups.get(node.instance)?.demote() && node.resetSkewAndRotation();
    isProjectionStyle = (key) => transformProps.has(key) || !!scaleCorrectors[key] || /^(transform|origin|opacity|visibility|pointerEvents)/.test(key);
    defaultLayoutTransition = {
      duration: 0.45,
      ease: [0.4, 0, 0.1, 1]
    };
  }
});

// node_modules/motion-dom/dist/es/events/add-dom-event.mjs
function addDomEvent(target, eventName, handler, options = { passive: !0 }) {
  return target.addEventListener(eventName, handler, options), () => target.removeEventListener(eventName, handler, options);
}
var init_add_dom_event = __esm({
  "node_modules/motion-dom/dist/es/events/add-dom-event.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/projection/utils/measure.mjs
function measurePageBox(element, rootProjectionNode2, transformPagePoint) {
  let viewportBox = measureViewportBox(element, transformPagePoint), { scroll } = rootProjectionNode2;
  return scroll && (translateAxis(viewportBox.x, scroll.offset.x), translateAxis(viewportBox.y, scroll.offset.y)), viewportBox;
}
var measureDocumentScroll, init_measure = __esm({
  "node_modules/motion-dom/dist/es/projection/utils/measure.mjs"() {
    init_delta_apply();
    init_measure_viewport_box();
    measureDocumentScroll = () => ({
      x: document.documentElement.scrollLeft || document.body?.scrollLeft || 0,
      y: document.documentElement.scrollTop || document.body?.scrollTop || 0
    });
  }
});

// node_modules/motion-dom/dist/es/projection/node/DocumentProjectionNode.mjs
var DocumentProjectionNode, init_DocumentProjectionNode = __esm({
  "node_modules/motion-dom/dist/es/projection/node/DocumentProjectionNode.mjs"() {
    init_add_dom_event();
    init_measure();
    init_create_projection_node();
    DocumentProjectionNode = /* @__PURE__ */ createProjectionNode({
      attachResizeListener: (ref, notify2) => addDomEvent(ref, "resize", notify2),
      measureScroll: () => {
        let scroll = measureDocumentScroll(), { body } = document, style = body && getComputedStyle(body);
        if (style?.position === "fixed") {
          let { left, top } = body.getBoundingClientRect();
          scroll.x || (scroll.x = Math.max(0, parseFloat(style.marginLeft) - left)), scroll.y || (scroll.y = Math.max(0, parseFloat(style.marginTop) - top));
        }
        return scroll;
      },
      checkIsScrollRoot: () => !0
    });
  }
});

// node_modules/motion-dom/dist/es/projection/node/root.mjs
var rootProjectionNode, init_root = __esm({
  "node_modules/motion-dom/dist/es/projection/node/root.mjs"() {
    rootProjectionNode = {
      current: void 0
    };
  }
});

// node_modules/motion-dom/dist/es/projection/node/HTMLProjectionNode.mjs
var HTMLProjectionNode, init_HTMLProjectionNode = __esm({
  "node_modules/motion-dom/dist/es/projection/node/HTMLProjectionNode.mjs"() {
    init_create_projection_node();
    init_DocumentProjectionNode();
    init_root();
    HTMLProjectionNode = /* @__PURE__ */ createProjectionNode({
      measureScroll: (instance) => ({
        x: instance.scrollLeft,
        y: instance.scrollTop
      }),
      defaultParent: () => {
        if (!rootProjectionNode.current) {
          let documentNode = new DocumentProjectionNode({});
          documentNode.mount(window), documentNode.setOptions({ layoutScroll: !0 }), rootProjectionNode.current = documentNode;
        }
        return rootProjectionNode.current;
      },
      resetTransform: (instance, value) => {
        instance.style.transform = value !== void 0 ? value : "none";
      },
      checkIsScrollRoot: (instance) => window.getComputedStyle(instance).position === "fixed"
    });
  }
});

// node_modules/motion-dom/dist/es/render/utils/reduced-motion/state.mjs
var prefersReducedMotion, hasReducedMotionListener, init_state2 = __esm({
  "node_modules/motion-dom/dist/es/render/utils/reduced-motion/state.mjs"() {
    prefersReducedMotion = { current: null }, hasReducedMotionListener = { current: !1 };
  }
});

// node_modules/motion-dom/dist/es/render/utils/reduced-motion/index.mjs
function initPrefersReducedMotion() {
  if (hasReducedMotionListener.current = !0, !!isBrowser3)
    if (window.matchMedia) {
      let motionMediaQuery = window.matchMedia("(prefers-reduced-motion)"), setReducedMotionPreferences = () => prefersReducedMotion.current = motionMediaQuery.matches;
      motionMediaQuery.addEventListener("change", setReducedMotionPreferences), setReducedMotionPreferences();
    } else
      prefersReducedMotion.current = !1;
}
var isBrowser3, init_reduced_motion = __esm({
  "node_modules/motion-dom/dist/es/render/utils/reduced-motion/index.mjs"() {
    init_state2();
    isBrowser3 = typeof window < "u";
  }
});

// node_modules/motion-dom/dist/es/gestures/drag/measure-node.mjs
function createDragMeasureNode(visualElement, element, pending) {
  let listeners = {
    measure: new SubscriptionManager(),
    didUpdate: new SubscriptionManager()
  }, upgraded, stopUpgraded = [], node = {
    instance: element,
    root,
    path: [root],
    options: {},
    isMeasureOnly: !0,
    setOptions: (options) => {
      node.options = { ...node.options, ...options }, upgraded?.setOptions(options);
    },
    /**
     * Truthy like the full node's method, which HTMLVisualElement reads
     * (rather than calls) to default transform values.
     */
    isProjecting: noop,
    applyProjectionStyles: noop,
    prepareFlush: noop,
    removeElementScroll: (box) => box,
    mount: (el) => {
      node.instance = el;
    },
    updateLayout: () => {
      let { instance } = node;
      if (!instance)
        return;
      let { style } = instance, { transform } = style, { transformTemplate } = visualElement.getProps();
      style.transform = transformTemplate ? transformTemplate({}, "") : "none";
      let layoutBox = measurePageBox(instance, root, visualElement.getTransformPagePoint());
      style.transform = transform, roundBox(layoutBox), node.layout = { layoutBox }, listeners.measure.notify();
    },
    addEventListener: (name, handler) => upgraded ? upgraded.addEventListener(name, handler) : listeners[name]?.add(handler) || noop,
    /**
     * Hand over to a full node, and forward its events to listeners
     * added to this one. `release` is for a node drag() then owns, and
     * runs when this node is released.
     */
    upgrade: ([next, release5]) => {
      pending?.delete(node), upgraded = next, next.setOptions(node.options), node.isAnimationBlocked && (next.isAnimationBlocked = !0), stopUpgraded = ["measure", "didUpdate"].map((name) => next.addEventListener(name, (...args) => listeners[name].notify(...args))), release5 && stopUpgraded.push(release5);
    },
    /**
     * Keep the VisualElement's reference, so a remount (e.g. in
     * StrictMode) mounts this node again.
     */
    unmount: () => {
      node.instance = void 0;
    }
  }, release4 = () => {
    pending?.delete(node), stopUpgraded.forEach((stop) => stop()), node.unmount(), visualElement.projection === node && (visualElement.projection = void 0);
  };
  return visualElement.projection = node, pending?.add(node), [node, release4];
}
var root, init_measure_node = __esm({
  "node_modules/motion-dom/dist/es/gestures/drag/measure-node.mjs"() {
    init_es();
    init_round();
    init_measure();
    root = {
      updateScroll: () => {
        root.scroll || (root.scroll = { offset: measureDocumentScroll() });
      }
    };
  }
});

// node_modules/motion-dom/dist/es/animation/FollowAnimation.mjs
var active, tickAll, FollowAnimation, init_FollowAnimation = __esm({
  "node_modules/motion-dom/dist/es/animation/FollowAnimation.mjs"() {
    init_sync_time();
    init_velocity();
    init_resolve_start_time();
    init_WithPromise();
    init_frame();
    active = /* @__PURE__ */ new Set(), tickAll = ({ timestamp }) => {
      active.forEach((animation) => animation.tick(timestamp));
    }, FollowAnimation = class extends WithPromise {
      constructor(options) {
        super(), this.state = "idle", this.startTime = 0, this.currentTime = 0, this.started = !1, this.hasNextTarget = !1, this.nextTarget = 0, this.stop = () => {
          this.state !== "idle" && (this.teardown(), this.options.onStop?.());
        }, this.options = options, this.factory = options.type, this.generator = this.factory(options);
        let { driver } = options;
        driver && (this.driver = driver((timestamp) => this.tick(timestamp))), this.startTime = this.now(), this.state = "running", this.driver ? this.driver.start() : (active.size || frame.update(tickAll, !0), active.add(this));
      }
      /**
       * Aim at a new target from wherever the animation has reached by the
       * next tick. `velocity` fixes the velocity to steer with, otherwise
       * the generator's is used.
       */
      setTarget(target, velocity) {
        this.nextTarget = target, this.nextVelocity = velocity, this.hasNextTarget = !0;
      }
      /**
       * Steer towards new keyframes from the current position and velocity.
       * Springs are updated in place; other generators are recreated.
       */
      retarget(keyframes2, velocity) {
        let { options, generator } = this;
        options.keyframes = keyframes2, options.velocity = velocity, this.startTime = this.now(), this.currentTime = 0, generator.retarget ? generator.retarget(keyframes2, velocity) : this.generator = this.factory(options);
      }
      tick(timestamp) {
        let { options, hasNextTarget: retargeted } = this, { delay: delay2 = 0, onUpdate, onPlay } = options;
        this.started || (this.startTime = resolveStartTime(this.startTime, timestamp));
        let elapsed = Math.round(timestamp - this.startTime) - delay2, t = this.currentTime = Math.max(0, elapsed), state = this.generator.next(t), value = elapsed < 0 ? options.keyframes[0] : state.value;
        if (retargeted) {
          this.hasNextTarget = !1;
          let { keyframes: keyframes2 } = options;
          keyframes2[0] = value, keyframes2[1] = this.nextTarget, this.retarget(keyframes2, this.nextVelocity ?? this.getGeneratorVelocity());
        }
        (retargeted || !this.started) && (this.started = !0, onPlay?.()), this.state === "running" && (onUpdate?.(value), state.done && elapsed >= 0 && !retargeted && !this.hasNextTarget && this.state === "running" && (this.notifyFinished(), this.teardown(), this.state = "finished", options.onComplete?.()));
      }
      getGeneratorVelocity() {
        return calcGeneratorVelocity(this.generator, this.currentTime, this.options.velocity);
      }
      now() {
        return this.driver ? this.driver.now() : time.now();
      }
      teardown() {
        this.state = "idle", this.driver ? this.driver.stop() : (active.delete(this), active.size || cancelFrame(tickAll));
      }
    };
  }
});

// node_modules/motion-dom/dist/es/gestures/utils/is-primary-pointer.mjs
var isPrimaryPointer, init_is_primary_pointer = __esm({
  "node_modules/motion-dom/dist/es/gestures/utils/is-primary-pointer.mjs"() {
    isPrimaryPointer = (event) => event.pointerType === "mouse" ? typeof event.button != "number" || event.button <= 0 : event.isPrimary !== !1;
  }
});

// node_modules/motion-dom/dist/es/events/event-info.mjs
function extractEventInfo(event) {
  return {
    point: {
      x: event.pageX,
      y: event.pageY
    }
  };
}
var addPointerInfo, init_event_info = __esm({
  "node_modules/motion-dom/dist/es/events/event-info.mjs"() {
    init_is_primary_pointer();
    addPointerInfo = (handler) => (event) => isPrimaryPointer(event) && handler(event, extractEventInfo(event));
  }
});

// node_modules/motion-dom/dist/es/events/add-pointer-event.mjs
function addPointerEvent(target, eventName, handler, options) {
  return addDomEvent(target, eventName, addPointerInfo(handler), options);
}
var init_add_pointer_event = __esm({
  "node_modules/motion-dom/dist/es/events/add-pointer-event.mjs"() {
    init_add_dom_event();
    init_event_info();
  }
});

// node_modules/motion-dom/dist/es/gestures/pan/PanSession.mjs
function transformPoint(info, transformPagePoint) {
  return transformPagePoint ? { point: transformPagePoint(info.point) } : info;
}
function subtractPoint(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}
function getPanInfo({ point }, history) {
  return {
    point,
    delta: subtractPoint(point, lastDevicePoint(history)),
    offset: subtractPoint(point, startDevicePoint(history)),
    velocity: getVelocity(history, 0.1)
  };
}
function startDevicePoint(history) {
  return history[0];
}
function lastDevicePoint(history) {
  return history[history.length - 1];
}
function getVelocity(history, timeDelta) {
  if (history.length < 2)
    return { x: 0, y: 0 };
  let i = history.length - 1, timestampedPoint, lastPoint = lastDevicePoint(history);
  for (; i >= 0 && (timestampedPoint = history[i], !(lastPoint.timestamp - timestampedPoint.timestamp > secondsToMilliseconds(timeDelta))); )
    i--;
  timestampedPoint === history[0] && history.length > 2 && lastPoint.timestamp - timestampedPoint.timestamp > secondsToMilliseconds(timeDelta) * 2 && (timestampedPoint = history[1]);
  let seconds = millisecondsToSeconds(lastPoint.timestamp - timestampedPoint.timestamp);
  if (seconds === 0)
    return { x: 0, y: 0 };
  let currentVelocity = {
    x: (lastPoint.x - timestampedPoint.x) / seconds,
    y: (lastPoint.y - timestampedPoint.y) / seconds
  };
  return currentVelocity.x === 1 / 0 && (currentVelocity.x = 0), currentVelocity.y === 1 / 0 && (currentVelocity.y = 0), currentVelocity;
}
var overflowStyles, PanSession, getScroll, init_PanSession = __esm({
  "node_modules/motion-dom/dist/es/gestures/pan/PanSession.mjs"() {
    init_add_dom_event();
    init_add_pointer_event();
    init_event_info();
    init_frame();
    init_sync_time();
    init_is_primary_pointer();
    init_es();
    overflowStyles = /* @__PURE__ */ new Set(["auto", "scroll"]), PanSession = class {
      constructor(event, handlers, { transformPagePoint, contextWindow, dragSnapToOrigin = !1, distanceThreshold = 3, element, immediate } = {}) {
        if (this.handlers = {}, this.scrollPositions = /* @__PURE__ */ new Map(), this.isOtherPointer = ({ pointerId }) => this.pointerId != null && pointerId != null && pointerId !== this.pointerId, this.updatePoint = () => {
          if (!(this.lastMoveEvent && this.lastMoveEventInfo))
            return;
          this.hasPendingMove = !1, this.lastRawMoveEventInfo && (this.lastMoveEventInfo = transformPoint(this.lastRawMoveEventInfo, this.transformPagePoint));
          let info2 = getPanInfo(this.lastMoveEventInfo, this.history), isPanStarted = !!this.startEvent, { point: point2, offset } = info2;
          if (!isPanStarted && !(Math.sqrt(offset.x ** 2 + offset.y ** 2) >= this.distanceThreshold))
            return;
          this.history.push({ ...point2, timestamp: time.now() });
          let { onStart, onMove } = this.handlers;
          isPanStarted || (onStart?.(this.lastMoveEvent, info2), this.startEvent = this.lastMoveEvent), onMove?.(this.lastMoveEvent, info2);
        }, this.handlePointerMove = (event2, info2, preventSelection2) => {
          this.isOtherPointer(event2) || (preventSelection2 && event2.preventDefault(), this.handleScroll(window), this.lastMoveEvent = event2, this.lastRawMoveEventInfo = info2, this.lastMoveEventInfo = transformPoint(info2, this.transformPagePoint), this.hasPendingMove = !0, frame.update(this.updatePoint, !0));
        }, this.handlePointerUp = (event2, info2) => {
          if (this.isOtherPointer(event2))
            return;
          this.hasPendingMove && this.updatePoint(), this.end();
          let { onEnd, onSessionEnd, resumeAnimation } = this.handlers;
          if ((this.dragSnapToOrigin || !this.startEvent) && resumeAnimation?.(), !(this.lastMoveEvent && this.lastMoveEventInfo))
            return;
          let panInfo = getPanInfo(event2.type === "pointercancel" ? this.lastMoveEventInfo : transformPoint(info2, this.transformPagePoint), this.history);
          this.startEvent && onEnd?.(event2, panInfo), onSessionEnd?.(event2, panInfo);
        }, !isPrimaryPointer(event))
          return;
        this.pointerId = event.pointerId, this.dragSnapToOrigin = dragSnapToOrigin, this.handlers = handlers, this.transformPagePoint = transformPagePoint, this.distanceThreshold = immediate ? 0 : distanceThreshold;
        let target = contextWindow || window, info = extractEventInfo(event), initialInfo = transformPoint(info, this.transformPagePoint), { point } = initialInfo;
        this.history = [{ ...point, timestamp: time.now() }];
        let { onSessionStart } = handlers;
        if (onSessionStart && onSessionStart(event, getPanInfo(initialInfo, this.history)), element) {
          let current = element.parentElement;
          for (; current; ) {
            let style = getComputedStyle(current);
            (overflowStyles.has(style.overflowX) || overflowStyles.has(style.overflowY)) && this.scrollPositions.set(current, getScroll(current)), current = current.parentElement;
          }
          this.scrollPositions.set(window, getScroll(window)), this.removeScrollListeners = pipe(
            // Capture listener catches element scroll events as they bubble
            addDomEvent(window, "scroll", (event2) => this.handleScroll(event2.target), {
              capture: !0
            }),
            // Direct window scroll listener (window scroll doesn't bubble)
            addDomEvent(window, "scroll", () => this.handleScroll(window), {})
          );
        }
        let preventSelection = event.pointerType === "mouse" && this.scrollPositions.size > 1, eventOptions = { passive: !preventSelection, capture: !0 };
        this.removeListeners = pipe(addPointerEvent(target, "pointermove", (event2, info2) => this.handlePointerMove(event2, info2, preventSelection), eventOptions), addPointerEvent(target, "pointerup", this.handlePointerUp, eventOptions), addPointerEvent(target, "pointercancel", this.handlePointerUp, eventOptions)), immediate && (this.handlePointerMove(event, info), this.updatePoint());
      }
      /**
       * Handle scroll compensation during drag.
       *
       * For element scroll: adjusts history origin since pageX/pageY doesn't change.
       * For window scroll: adjusts lastMoveEventInfo since pageX/pageY would change.
       */
      handleScroll(target) {
        let initial = this.scrollPositions.get(target);
        if (!initial)
          return;
        let isWindow = target === window, current = getScroll(target), delta = { x: current.x - initial.x, y: current.y - initial.y };
        delta.x === 0 && delta.y === 0 || (isWindow ? this.lastMoveEventInfo && (this.lastMoveEventInfo.point.x += delta.x, this.lastMoveEventInfo.point.y += delta.y) : (this.history[0].x -= delta.x, this.history[0].y -= delta.y), this.scrollPositions.set(target, current), frame.update(this.updatePoint, !0));
      }
      updateHandlers(handlers) {
        this.handlers = handlers;
      }
      end() {
        this.removeListeners?.(), this.removeScrollListeners?.(), this.scrollPositions.clear(), cancelFrame(this.updatePoint);
      }
    }, getScroll = (target) => target === window ? { x: window.scrollX, y: window.scrollY } : {
      x: target.scrollLeft,
      y: target.scrollTop
    };
  }
});

// node_modules/motion-dom/dist/es/gestures/press/utils/is-text-input.mjs
function isElementTextInput(element) {
  return textInputElements.has(element.tagName) || element.isContentEditable === !0;
}
var textInputElements, init_is_text_input = __esm({
  "node_modules/motion-dom/dist/es/gestures/press/utils/is-text-input.mjs"() {
    textInputElements = /* @__PURE__ */ new Set(["INPUT", "SELECT", "TEXTAREA"]);
  }
});

// node_modules/motion-dom/dist/es/gestures/drag/state/controls.mjs
var elementDragControls, init_controls = __esm({
  "node_modules/motion-dom/dist/es/gestures/drag/state/controls.mjs"() {
    elementDragControls = /* @__PURE__ */ new WeakMap();
  }
});

// node_modules/motion-dom/dist/es/gestures/drag/state/is-active.mjs
function isDragActive() {
  return isDragging.x || isDragging.y;
}
var isDragging, init_is_active = __esm({
  "node_modules/motion-dom/dist/es/gestures/drag/state/is-active.mjs"() {
    isDragging = {
      x: !1,
      y: !1
    };
  }
});

// node_modules/motion-dom/dist/es/gestures/drag/state/set-active.mjs
function setDragLock(axis) {
  return axis === "x" || axis === "y" ? isDragging[axis] ? null : (isDragging[axis] = !0, () => {
    isDragging[axis] = !1;
  }) : isDragging.x || isDragging.y ? null : (isDragging.x = isDragging.y = !0, () => {
    isDragging.x = isDragging.y = !1;
  });
}
var init_set_active = __esm({
  "node_modules/motion-dom/dist/es/gestures/drag/state/set-active.mjs"() {
    init_is_active();
  }
});

// node_modules/motion-dom/dist/es/gestures/drag/utils/constraints.mjs
function applyConstraints(point, { min, max }, elastic) {
  return min !== void 0 && point < min ? point = elastic ? mixNumber(min, point, elastic.min) : Math.max(point, min) : max !== void 0 && point > max && (point = elastic ? mixNumber(max, point, elastic.max) : Math.min(point, max)), point;
}
function calcRelativeAxisConstraints(min, max) {
  let constraints = {};
  return min !== void 0 && (constraints.min = min), max !== void 0 && (constraints.max = max), constraints;
}
function calcViewportAxisConstraints(layoutAxis, constraintsAxis) {
  let min = constraintsAxis.min - layoutAxis.min, max = constraintsAxis.max - layoutAxis.max;
  return constraintsAxis.max - constraintsAxis.min < layoutAxis.max - layoutAxis.min && ([min, max] = [max, min]), { min, max };
}
function calcViewportConstraints(layoutBox, constraintsBox) {
  return {
    x: calcViewportAxisConstraints(layoutBox.x, constraintsBox.x),
    y: calcViewportAxisConstraints(layoutBox.y, constraintsBox.y)
  };
}
function calcOrigin(source, target) {
  let origin = 0.5, sourceLength = calcLength(source), targetLength = calcLength(target);
  return targetLength > sourceLength ? origin = progress(target.min, target.max - sourceLength, source.min) : sourceLength > targetLength && (origin = progress(source.min, source.max - targetLength, target.min)), clamp(0, 1, origin);
}
function resolveDragElastic(dragElastic = defaultElastic) {
  return dragElastic === !1 ? dragElastic = 0 : dragElastic === !0 && (dragElastic = defaultElastic), {
    x: resolveAxisElastic(dragElastic, "left", "right"),
    y: resolveAxisElastic(dragElastic, "top", "bottom")
  };
}
function resolveAxisElastic(dragElastic, minLabel, maxLabel) {
  return {
    min: resolvePointElastic(dragElastic, minLabel),
    max: resolvePointElastic(dragElastic, maxLabel)
  };
}
function resolvePointElastic(dragElastic, label) {
  return typeof dragElastic == "number" ? dragElastic : dragElastic[label] || 0;
}
var defaultElastic, init_constraints = __esm({
  "node_modules/motion-dom/dist/es/gestures/drag/utils/constraints.mjs"() {
    init_delta_calc();
    init_number();
    init_es();
    defaultElastic = 0.35;
  }
});

// node_modules/motion-dom/dist/es/gestures/drag/VisualElementDragControls.mjs
function measureScroll(projection) {
  let key = "";
  for (let node of projection.path) {
    node.scroll = void 0, node.updateScroll();
    let { scroll } = node;
    node !== projection.root && scroll && (key += scroll.offset.x + "," + scroll.offset.y + ",");
  }
  return key;
}
function isElementConstraints(constraints) {
  return !!constraints && typeof constraints == "object" && ("current" in constraints || "nodeType" in constraints);
}
function startResizeObservers(element, constraintsElement, onResize) {
  if (typeof ResizeObserver > "u")
    return noop;
  let initial = /* @__PURE__ */ new Set([element, constraintsElement]), observer = new ResizeObserver((entries2) => entries2.forEach(({ target }) => initial.delete(target) || onResize()));
  return initial.forEach((target) => observer.observe(target)), addToScope(() => observer.disconnect());
}
function shouldDrag(direction, drag2, currentDirection) {
  return (drag2 === !0 || drag2 === direction) && (currentDirection === null || currentDirection === direction);
}
var BaseDragControls, resolveConstraintsElement, getCurrentDirection, init_VisualElementDragControls = __esm({
  "node_modules/motion-dom/dist/es/gestures/drag/VisualElementDragControls.mjs"() {
    init_es();
    init_css_variables_conversion();
    init_is_css_variable();
    init_add_dom_event();
    init_add_pointer_event();
    init_frame();
    init_conversion();
    init_delta_calc();
    init_models();
    init_each_axis();
    init_measure();
    init_active();
    init_number();
    init_units();
    init_add_will_change();
    init_PanSession();
    init_is_text_input();
    init_controls();
    init_set_active();
    init_constraints();
    BaseDragControls = class {
      constructor(visualElement, releaseAxis2, readProps = () => visualElement.getProps()) {
        this.releaseAxis = releaseAxis2, this.isDragging = !1, this.currentDirection = null, this.originPoint = { x: 0, y: 0 }, this.constraints = !1, this.elastic = createBox(), this.press = (event) => {
          let element = this.visualElement.current, { drag: drag2, dragListener = !0 } = this.getProps(), target = event.target, isClickingTextInputChild = target !== element && isElementTextInput(target);
          drag2 && dragListener && !isClickingTextInputChild && this.start(event);
        }, this.visualElement = visualElement, this.readProps = readProps;
      }
      start(originEvent, options = {}) {
        if (this.visualElement.presenceContext?.isPresent === !1)
          return;
        let onSessionStart = (event) => {
          options.snapToCursor && this.snapToCursor(event), this.stopAnimation();
        }, onStart = (event, info) => {
          let { drag: drag2, dragConstraints, dragPropagation, onDragStart } = this.getProps();
          if (drag2 && !dragPropagation && (this.openDragLock?.(), this.openDragLock = setDragLock(drag2), !this.openDragLock))
            return;
          this.latestPointerEvent = event, this.latestPanInfo = info, this.isDragging = !0, this.currentDirection = null;
          let { projection } = this.visualElement;
          projection?.isMeasureOnly && (measureScroll(projection), projection.updateLayout()), this.resolveConstraints(), projection && (projection.isAnimationBlocked = !0, projection.target = void 0), eachAxis((axis) => {
            let current = this.getAxisMotionValue(axis).get() || 0;
            if (isCSSVariableToken(current) && (current = getVariableValue(current, this.visualElement.current) || 0), px.test(current))
              current = parseFloat(current);
            else if (percent.test(current)) {
              let measuredAxis = projection?.layout?.layoutBox[axis];
              measuredAxis && (current = calcLength(measuredAxis) * (parseFloat(current) / 100));
            }
            this.originPoint[axis] = current;
          }), this.point = typeof dragConstraints == "function" && dragConstraints(this), onDragStart && frame.update(() => onDragStart(event, info), !1, !0), addValueToWillChange(this.visualElement, "transform"), this.visualElement.animationState?.setActive("whileDrag", !0);
        }, onMove = (event, info) => {
          this.latestPointerEvent = event, this.latestPanInfo = info;
          let { dragPropagation, dragDirectionLock, onDirectionLock, onDrag } = this.getProps();
          if (!dragPropagation && !this.openDragLock)
            return;
          let { offset } = info;
          if (dragDirectionLock && this.currentDirection === null) {
            if (this.currentDirection = getCurrentDirection(offset), this.currentDirection === null)
              return;
            onDirectionLock && onDirectionLock(this.currentDirection);
          }
          this.updateAxis("x", offset), this.updateAxis("y", offset), this.point && this.point.move(), this.visualElement.render(), onDrag && frame.update(() => onDrag(event, info), !1, !0);
        }, onSessionEnd = (event, info) => {
          this.stop(event, info), this.latestPointerEvent = this.latestPanInfo = null;
        }, resumeAnimation = () => {
          let { dragSnapToOrigin: snap } = this.getProps();
          (snap || this.constraints || this.point) && this.startAnimation({ x: 0, y: 0 });
        }, { dragSnapToOrigin } = this.getProps();
        this.panSession && this.stop(), this.panSession = new PanSession(originEvent, {
          onSessionStart,
          onStart,
          onMove,
          onSessionEnd,
          resumeAnimation
        }, {
          ...options,
          transformPagePoint: this.visualElement.getTransformPagePoint(),
          dragSnapToOrigin,
          contextWindow: this.visualElement.current?.ownerDocument.defaultView,
          element: this.visualElement.current
        });
      }
      /**
       * @param dragAxes - The axes to animate on release, if not the `drag`
       * prop's, e.g. when drag was disabled mid-gesture.
       */
      stop(event, panInfo, dragAxes) {
        let finalEvent = event || this.latestPointerEvent, finalPanInfo = panInfo || this.latestPanInfo, isDragging2 = this.isDragging;
        if (this.cancel(), !isDragging2 || !finalPanInfo || !finalEvent)
          return;
        let { velocity } = finalPanInfo;
        this.startAnimation(velocity, dragAxes);
        let { onDragEnd } = this.getProps();
        onDragEnd && frame.postRender(() => onDragEnd(finalEvent, finalPanInfo));
      }
      cancel() {
        this.isDragging = !1;
        let { projection, animationState } = this.visualElement;
        projection && (projection.isAnimationBlocked = !1), this.endPanSession(), !this.getProps().dragPropagation && this.openDragLock && (this.openDragLock(), this.openDragLock = null), animationState?.setActive("whileDrag", !1);
      }
      /**
       * Clean up the pan session without modifying other drag state.
       * This is used during unmount to ensure event listeners are removed
       * without affecting projection animations or drag locks.
       */
      endPanSession() {
        this.panSession?.end(), this.panSession = void 0;
      }
      updateAxis(axis, offset) {
        let { drag: drag2 } = this.readProps();
        if (!offset || !shouldDrag(axis, drag2, this.currentDirection))
          return;
        let axisValue = this.getAxisMotionValue(axis), next = this.originPoint[axis] + offset[axis], constraints = this.constraints && this.constraints[axis];
        constraints && (next = applyConstraints(next, constraints, this.elastic[axis])), this.point ? this.point[axis] = next : axisValue.set(next);
      }
      resolveConstraints() {
        let { dragConstraints, dragElastic } = this.getProps();
        if (isElementConstraints(dragConstraints))
          (!this.constraints || this.scroll !== measureScroll(this.visualElement.projection)) && (this.constraints = this.resolveRefConstraints());
        else if (dragConstraints && typeof dragConstraints == "object") {
          let { top, left, bottom, right } = dragConstraints;
          this.constraints = {
            x: calcRelativeAxisConstraints(left, right),
            y: calcRelativeAxisConstraints(top, bottom)
          };
        } else
          this.constraints = !1;
        this.elastic = resolveDragElastic(dragElastic);
      }
      resolveRefConstraints() {
        let { dragConstraints: constraints, onMeasureDragConstraints } = this.getProps();
        if (!isElementConstraints(constraints))
          return !1;
        let constraintsElement = resolveConstraintsElement(constraints), { projection } = this.visualElement;
        if (!projection || !projection.layout)
          return !1;
        this.scroll = measureScroll(projection);
        let constraintsBox = measurePageBox(constraintsElement, projection.root, this.visualElement.getTransformPagePoint()), measuredConstraints = calcViewportConstraints(projection.layout.layoutBox, projection.removeElementScroll(constraintsBox));
        if (onMeasureDragConstraints) {
          let userConstraints = onMeasureDragConstraints(convertBoxToBoundingBox(measuredConstraints));
          userConstraints && (measuredConstraints = convertBoundingBoxToBox(userConstraints));
        }
        return measuredConstraints;
      }
      startAnimation(velocity, dragAxes) {
        let { drag: drag2, dragMomentum, dragElastic, dragTransition, dragSnapToOrigin, onDragTransitionEnd } = this.getProps(), options = {
          bounceStiffness: dragElastic ? 200 : 1e6,
          bounceDamping: dragElastic ? 40 : 1e7,
          timeConstant: 750,
          restDelta: 1,
          restSpeed: 10,
          ...dragTransition
        }, axisVelocity = (axis) => dragMomentum && !(this.point && dragSnapToOrigin) && shouldDrag(axis, dragAxes || drag2, this.currentDirection) ? velocity[axis] : 0;
        if (this.point && !dragSnapToOrigin)
          return this.point.release({ x: axisVelocity("x"), y: axisVelocity("y") }, options).then(onDragTransitionEnd);
        let constraints = this.constraints || {}, momentumAnimations = eachAxis((axis) => {
          if (!shouldDrag(axis, dragAxes || drag2, this.currentDirection))
            return;
          let transition = constraints[axis] || {};
          (dragSnapToOrigin === !0 || dragSnapToOrigin === axis) && (transition = { min: 0, max: 0 });
          let inertia2 = {
            type: "inertia",
            velocity: axisVelocity(axis),
            ...options,
            ...transition
          }, value = this.getAxisMotionValue(axis);
          return addValueToWillChange(this.visualElement, axis), this.releaseAxis(axis, value, inertia2, this.visualElement);
        });
        return Promise.all(momentumAnimations).then(onDragTransitionEnd);
      }
      stopAnimation() {
        eachAxis((axis) => this.getAxisMotionValue(axis).stop());
      }
      /**
       * Drag works differently depending on which props are provided.
       *
       * - If _dragX and _dragY are provided, we output the gesture delta directly to those motion values.
       * - Otherwise, we apply the delta to the x/y motion values.
       */
      getAxisMotionValue(axis) {
        let dragKey = `_drag${axis.toUpperCase()}`, externalMotionValue = this.readProps()[dragKey];
        return externalMotionValue || this.visualElement.getValue(axis, this.visualElement.latestValues[axis] ?? 0);
      }
      /**
       * Measure the live box - projection.layout may or may not include the
       * drag transform, depending on when it was measured.
       */
      snapToCursor({ clientX, clientY }) {
        let { drag: drag2 } = this.getProps(), point = { x: clientX, y: clientY }, cursor = this.visualElement.getTransformPagePoint()?.(point) || point, box = this.visualElement.measureViewportBox();
        eachAxis((axis) => {
          if (!shouldDrag(axis, drag2, this.currentDirection))
            return;
          let axisValue = this.getAxisMotionValue(axis), { min, max } = box[axis];
          axisValue.set((axisValue.get() || 0) + cursor[axis] - mixNumber(min, max, 0.5));
        });
      }
      /**
       * When the viewport resizes we want to check if the measured constraints
       * have changed and, if so, reposition the element within those new constraints
       * relative to where it was before the resize.
       */
      scalePositionWithinConstraints() {
        if (!this.visualElement.current)
          return;
        let { drag: drag2, dragConstraints } = this.getProps(), { projection } = this.visualElement;
        if (!isElementConstraints(dragConstraints) || !projection || !this.constraints)
          return;
        this.stopAnimation();
        let constraints = this.constraints, boxProgress = { x: 0, y: 0 };
        eachAxis((axis) => {
          let latest = this.getAxisMotionValue(axis).get();
          boxProgress[axis] = calcOrigin({ min: latest, max: latest }, constraints[axis]);
        });
        let { transformTemplate } = this.visualElement.getProps();
        this.visualElement.current.style.transform = transformTemplate ? transformTemplate({}, "") : "none", projection.root?.updateScroll(), projection.updateLayout(), this.constraints = !1, this.resolveConstraints(), eachAxis((axis) => {
          let axisValue = this.getAxisMotionValue(axis);
          if (!shouldDrag(axis, drag2, null) || !axisValue.get())
            return;
          let { min, max } = this.constraints[axis];
          axisValue.set(mixNumber(min, max, boxProgress[axis]));
        }), this.visualElement.render();
      }
      addListeners() {
        if (!this.visualElement.current)
          return;
        elementDragControls.set(this.visualElement, this);
        let element = this.visualElement.current, stopPointerListener = addPointerEvent(element, "pointerdown", this.press), stopResizeObservers, measureDragConstraints = () => {
          let { dragConstraints } = this.getProps(), constraintsElement = isElementConstraints(dragConstraints) && resolveConstraintsElement(dragConstraints);
          constraintsElement && (this.constraints = this.resolveRefConstraints(), stopResizeObservers || (stopResizeObservers = startResizeObservers(element, constraintsElement, () => this.scalePositionWithinConstraints())));
        }, { projection } = this.visualElement, stopMeasureLayoutListener = projection.addEventListener("measure", measureDragConstraints);
        projection.layout || (projection.root?.updateScroll(), projection.updateLayout()), frame.read(measureDragConstraints);
        let stopResizeListener = addDomEvent(window, "resize", () => this.scalePositionWithinConstraints()), stopLayoutUpdateListener = projection.addEventListener("didUpdate", (({ delta, hasLayoutChanged }) => {
          this.isDragging && hasLayoutChanged && (eachAxis((axis) => {
            if (!shouldDrag(axis, this.getProps().drag, this.currentDirection))
              return;
            let motionValue2 = this.getAxisMotionValue(axis);
            this.originPoint[axis] += delta[axis].translate, motionValue2.set(motionValue2.get() + delta[axis].translate);
          }), this.visualElement.render());
        }));
        return () => {
          stopResizeListener(), stopPointerListener(), stopMeasureLayoutListener(), stopLayoutUpdateListener(), stopResizeObservers?.();
        };
      }
      getProps() {
        let props = this.readProps(), { dragElastic = defaultElastic, dragMomentum = !0 } = props;
        return { ...props, dragElastic, dragMomentum };
      }
    };
    resolveConstraintsElement = (constraints) => "current" in constraints ? constraints.current : constraints;
    getCurrentDirection = (offset, lockThreshold = 10) => Math.abs(offset.y) > lockThreshold ? "y" : Math.abs(offset.x) > lockThreshold ? "x" : null;
  }
});

// node_modules/motion-dom/dist/es/gestures/drag/component.mjs
var releaseAxis, VisualElementDragControls, init_component = __esm({
  "node_modules/motion-dom/dist/es/gestures/drag/component.mjs"() {
    init_motion_value();
    init_VisualElementDragControls();
    releaseAxis = (axis, value, transition, element) => value.start(animateMotionValue(axis, value, 0, transition, element, !1)), VisualElementDragControls = class extends BaseDragControls {
      constructor(visualElement, readProps) {
        super(visualElement, releaseAxis, readProps);
      }
    };
  }
});

// node_modules/motion-dom/dist/es/gestures/utils/setup.mjs
function setupGesture(elementOrSelector, options) {
  let elements = resolveElements(elementOrSelector), gestureAbortController = new AbortController(), eventOptions = {
    passive: !0,
    ...options,
    signal: gestureAbortController.signal
  }, cancel = addToScope(() => gestureAbortController.abort());
  return [elements, eventOptions, cancel];
}
var init_setup = __esm({
  "node_modules/motion-dom/dist/es/gestures/utils/setup.mjs"() {
    init_resolve_elements();
    init_active();
  }
});

// node_modules/motion-dom/dist/es/gestures/hover.mjs
function isValidHover(event) {
  return !(event.pointerType === "touch" || isDragActive());
}
function hover(elementOrSelector, onHoverStart, options = {}) {
  onHoverStart = bindToScope(onHoverStart);
  let [elements, eventOptions, cancel] = setupGesture(elementOrSelector, options);
  return elements.forEach((element) => {
    let isPressed = !1, deferredHoverEnd = !1, hoverEndCallback, removePointerLeave = () => {
      element.removeEventListener("pointerleave", onPointerLeave);
    }, endHover = (event) => {
      hoverEndCallback && (hoverEndCallback(event), hoverEndCallback = void 0), removePointerLeave();
    }, onPointerUp = (event) => {
      isPressed = !1, window.removeEventListener("pointerup", onPointerUp), window.removeEventListener("pointercancel", onPointerUp), deferredHoverEnd && (deferredHoverEnd = !1, endHover(event));
    }, onPointerDown = () => {
      isPressed = !0, window.addEventListener("pointerup", onPointerUp, eventOptions), window.addEventListener("pointercancel", onPointerUp, eventOptions);
    }, onPointerLeave = (leaveEvent) => {
      if (leaveEvent.pointerType !== "touch") {
        if (isPressed) {
          deferredHoverEnd = !0;
          return;
        }
        endHover(leaveEvent);
      }
    }, onPointerEnter = (enterEvent) => {
      if (!isValidHover(enterEvent))
        return;
      deferredHoverEnd = !1;
      let onHoverEnd = onHoverStart(element, enterEvent);
      typeof onHoverEnd == "function" && (hoverEndCallback = onHoverEnd, element.addEventListener("pointerleave", onPointerLeave, eventOptions));
    };
    element.addEventListener("pointerenter", onPointerEnter, eventOptions), element.addEventListener("pointerdown", onPointerDown, eventOptions);
  }), cancel;
}
var init_hover = __esm({
  "node_modules/motion-dom/dist/es/gestures/hover.mjs"() {
    init_active();
    init_is_active();
    init_setup();
  }
});

// node_modules/motion-dom/dist/es/gestures/utils/is-node-or-child.mjs
var isNodeOrChild, init_is_node_or_child = __esm({
  "node_modules/motion-dom/dist/es/gestures/utils/is-node-or-child.mjs"() {
    isNodeOrChild = (parent, child) => child ? parent === child ? !0 : isNodeOrChild(parent, child.parentElement) : !1;
  }
});

// node_modules/motion-dom/dist/es/gestures/press/utils/is-keyboard-accessible.mjs
function isElementKeyboardAccessible(element) {
  return keyboardAccessibleElements.has(element.tagName) || element.isContentEditable === !0;
}
var keyboardAccessibleElements, init_is_keyboard_accessible = __esm({
  "node_modules/motion-dom/dist/es/gestures/press/utils/is-keyboard-accessible.mjs"() {
    keyboardAccessibleElements = /* @__PURE__ */ new Set([
      "BUTTON",
      "INPUT",
      "SELECT",
      "TEXTAREA",
      "A"
    ]);
  }
});

// node_modules/motion-dom/dist/es/gestures/press/utils/state.mjs
var isPressing, init_state3 = __esm({
  "node_modules/motion-dom/dist/es/gestures/press/utils/state.mjs"() {
    isPressing = /* @__PURE__ */ new WeakSet();
  }
});

// node_modules/motion-dom/dist/es/gestures/press/utils/keyboard.mjs
function filterEvents(callback) {
  return (event) => {
    event.key === "Enter" && callback(event);
  };
}
function firePointerEvent(target, type) {
  target.dispatchEvent(new PointerEvent("pointer" + type, { isPrimary: !0, bubbles: !0 }));
}
var enableKeyboardPress, init_keyboard = __esm({
  "node_modules/motion-dom/dist/es/gestures/press/utils/keyboard.mjs"() {
    init_state3();
    enableKeyboardPress = (element, eventOptions) => {
      let isKeyPressing = !1, handleKeydown = filterEvents(() => {
        isKeyPressing || isPressing.has(element) || (isKeyPressing = !0, firePointerEvent(element, "down"));
      }), handleKeyup = filterEvents(() => {
        isKeyPressing && (isKeyPressing = !1, firePointerEvent(element, "up"));
      });
      element.addEventListener("keydown", handleKeydown, eventOptions), element.addEventListener("keyup", handleKeyup, eventOptions), element.addEventListener("blur", () => {
        element.removeEventListener("keydown", handleKeydown), element.removeEventListener("keyup", handleKeyup), isKeyPressing && firePointerEvent(element, "cancel");
      }, { ...eventOptions, once: !0 });
    };
  }
});

// node_modules/motion-dom/dist/es/gestures/press/index.mjs
function isValidPressEvent(event) {
  return isPrimaryPointer(event) && !isDragActive();
}
function press(targetOrSelector, onPressStart, options = {}) {
  onPressStart = bindToScope(onPressStart);
  let [targets, eventOptions, cancelEvents] = setupGesture(targetOrSelector, options), sequences = /* @__PURE__ */ new WeakMap(), startPress = (startEvent) => {
    let target = startEvent.currentTarget;
    if (!isValidPressEvent(startEvent) || claimedPointerDownEvents.has(startEvent))
      return;
    options.stopPropagation && claimedPointerDownEvents.add(startEvent);
    let { count: presses = 1, countTimeout = 0.3, hold: hold2 = 0, repeat } = options, downTime = time.now(), holdTime = secondsToMilliseconds(hold2), timeout = secondsToMilliseconds(countTimeout), previous = sequences.get(target);
    previous?.expire(exceeds(previous.event, startEvent, sequenceSlop)) ? previous = void 0 : previous && (cancelFrame(previous.expire), sequences.delete(target));
    let count = previous ? previous.count + 1 : 1, isFinal = count >= presses, isHeld2 = isFinal && (hold2 || repeat), isActive = !hold2, repeats = 0, handlers;
    if (isPressing.add(target), previous)
      handlers = previous.handlers;
    else {
      let result = onPressStart(target, startEvent);
      handlers = typeof result == "function" ? { onComplete: result } : result || {};
    }
    isFinal && isActive && handlers.onActive?.();
    let repeatTime = secondsToMilliseconds(repeat), length = holdTime || repeatTime, cycleEnd = downTime + length, isCycleStart = !0, tick = () => {
      if (eventOptions.signal.aborted)
        return cancelFrame(tick);
      let progress2 = Math.min(1 - (cycleEnd - time.now()) / length, 1);
      isCycleStart && progress2 < 1 && (progress2 = 0), isCycleStart = !1, handlers.onHold?.(progress2), !(progress2 < 1) && (isActive ? handlers.onRepeat?.(++repeats) : (isActive = !0, handlers.onActive?.()), repeat ? (isCycleStart = !0, cycleEnd += length = repeatTime) : cancelFrame(tick));
    }, endEventOptions = { ...eventOptions, capture: !0 }, onPointerEnd = (endEvent, success) => {
      if (isPrimaryPointer(endEvent))
        if (window.removeEventListener("pointerup", onPointerUp, endEventOptions), window.removeEventListener("pointercancel", onPointerCancel, endEventOptions), window.removeEventListener("pointermove", onPointerMove, endEventOptions), target.removeEventListener("contextmenu", preventDefault), cancelFrame(tick), isPressing.delete(target), isDragActive() && (success = !1), success && !isFinal) {
          let end = time.now(), expire = (force) => {
            let isAborted = eventOptions.signal.aborted;
            if (isAborted || force === !0 || time.now() - end > timeout)
              return cancelFrame(expire), sequences.delete(target), isAborted || handlers.onComplete?.(endEvent, { success: !1 }), !0;
          };
          sequences.set(target, {
            count,
            event: startEvent,
            handlers,
            expire
          }), frame.update(expire, !0);
        } else
          handlers.onComplete?.(endEvent, {
            success: success && isActive
          });
    }, onPointerUp = (upEvent) => {
      onPointerEnd(upEvent, target === window || target === document || options.useGlobalTarget || isNodeOrChild(target, upEvent.target));
    }, onPointerCancel = (cancelEvent) => {
      onPointerEnd(cancelEvent, !1);
    }, onPointerMove = (moveEvent) => {
      isPrimaryPointer(moveEvent) && ((repeat || !isActive) && exceeds(startEvent, moveEvent, holdSlop) || presses > 1 && isDragActive()) && onPointerCancel(moveEvent);
    };
    window.addEventListener("pointerup", onPointerUp, endEventOptions), window.addEventListener("pointercancel", onPointerCancel, endEventOptions), (isHeld2 || presses > 1) && window.addEventListener("pointermove", onPointerMove, endEventOptions), isHeld2 && (frame.update(tick, !0), target.addEventListener("contextmenu", preventDefault, {
      ...eventOptions,
      passive: !1
    }));
  };
  return targets.forEach((target) => {
    (options.useGlobalTarget ? window : target).addEventListener("pointerdown", startPress, eventOptions), isHTMLElement(target) && (target.addEventListener("focus", () => enableKeyboardPress(target, eventOptions), eventOptions), !isElementKeyboardAccessible(target) && !target.hasAttribute("tabindex") && (target.tabIndex = 0));
  }), cancelEvents;
}
var claimedPointerDownEvents, sequenceSlop, holdSlop, exceeds, preventDefault, init_press = __esm({
  "node_modules/motion-dom/dist/es/gestures/press/index.mjs"() {
    init_es();
    init_frame();
    init_sync_time();
    init_active();
    init_is_html_element();
    init_is_active();
    init_is_node_or_child();
    init_is_primary_pointer();
    init_setup();
    init_is_keyboard_accessible();
    init_keyboard();
    init_state3();
    claimedPointerDownEvents = /* @__PURE__ */ new WeakSet(), sequenceSlop = 100, holdSlop = 8, exceeds = (a, b, max) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) > max, preventDefault = (event) => event.preventDefault();
  }
});

// node_modules/motion-dom/dist/es/value/utils/follow.mjs
function follow(value, source, options) {
  let initialValue = value.get(), activeAnimation = null, set, unit = typeof initialValue == "string" ? initialValue.replace(/[\d.-]+(?:e[-+]?\d+)?/gi, "") : void 0, onUpdate = (v) => set(unit ? v + unit : v), onPlay = () => value.events?.animationStart?.notify(), stopAnimation = () => {
    activeAnimation && (activeAnimation.stop(), activeAnimation = null), value.animation = void 0;
  };
  if (value.attach((v, safeSet) => {
    set = safeSet;
    let target = asNumber(v);
    if (activeAnimation?.state === "running") {
      activeAnimation.setTarget(target, options.velocity);
      return;
    }
    let current = asNumber(value.get()), velocity = activeAnimation ? activeAnimation.getGeneratorVelocity() : value.getVelocity();
    if (stopAnimation(), current === target)
      return;
    let animationOptions = {
      keyframes: [current, target],
      velocity,
      restDelta: 1e-3,
      restSpeed: 0.01,
      ...options,
      onUpdate
    }, animation = activeAnimation = new FollowAnimation({
      ...animationOptions,
      onPlay
    });
    value.animation = animation, animation.then(() => {
      activeAnimation === animation && (activeAnimation = null, value.animation = void 0, value.events?.animationComplete?.notify());
    });
  }, stopAnimation), isMotionValue(source)) {
    let skipNextAnimation = options.skipInitialAnimation === !0, onSourceChange = (v) => {
      skipNextAnimation ? (skipNextAnimation = !1, value.jump(parseValue(v, unit), !1)) : value.set(parseValue(v, unit));
    }, removeSourceOnChange = source.on("change", onSourceChange), latest = source.get();
    asNumber(latest) - asNumber(value.get()) && onSourceChange(latest);
    let removeValueOnDestroy = value.on("destroy", removeSourceOnChange);
    return () => {
      removeSourceOnChange(), removeValueOnDestroy(), stopAnimation();
    };
  }
  return stopAnimation;
}
function parseValue(v, unit) {
  return unit ? v + unit : v;
}
var init_follow = __esm({
  "node_modules/motion-dom/dist/es/value/utils/follow.mjs"() {
    init_FollowAnimation();
    init_as_number();
    init_is_motion_value();
  }
});

// node_modules/motion-dom/dist/es/value/spring-value.mjs
function attachSpring(value, source, options) {
  return follow(value, source, { ...options, type: spring });
}
var init_spring_value = __esm({
  "node_modules/motion-dom/dist/es/value/spring-value.mjs"() {
    init_spring();
    init_follow();
  }
});

// node_modules/motion-dom/dist/es/render/feature-definitions.mjs
function setFeatureDefinitions(definitions) {
  featureDefinitions = definitions;
}
function getFeatureDefinitions() {
  return featureDefinitions;
}
var featureDefinitions, init_feature_definitions = __esm({
  "node_modules/motion-dom/dist/es/render/feature-definitions.mjs"() {
    featureDefinitions = {};
  }
});

// node_modules/motion-dom/dist/es/render/utils/is-animation-controls.mjs
function isAnimationControls(v) {
  return v !== null && typeof v == "object" && typeof v.start == "function";
}
var init_is_animation_controls = __esm({
  "node_modules/motion-dom/dist/es/render/utils/is-animation-controls.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/render/utils/is-variant-label.mjs
function isVariantLabel(v) {
  return typeof v == "string" || Array.isArray(v);
}
var init_is_variant_label = __esm({
  "node_modules/motion-dom/dist/es/render/utils/is-variant-label.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/render/utils/variant-props.mjs
var variantPriorityOrder, variantProps, init_variant_props = __esm({
  "node_modules/motion-dom/dist/es/render/utils/variant-props.mjs"() {
    variantPriorityOrder = [
      "animate",
      "whileInView",
      "whileFocus",
      "whileHover",
      "whileTap",
      "whileDrag",
      "whilePinch",
      "exit"
    ], variantProps = /* @__PURE__ */ ["initial"].concat(variantPriorityOrder);
  }
});

// node_modules/motion-dom/dist/es/render/utils/is-controlling-variants.mjs
function isControllingVariants(props) {
  if (isAnimationControls(props.animate))
    return !0;
  for (let i = 0; i < variantProps.length; i++)
    if (isVariantLabel(props[variantProps[i]]))
      return !0;
  return !1;
}
function isVariantNode(props) {
  return !!(isControllingVariants(props) || props.variants);
}
var init_is_controlling_variants = __esm({
  "node_modules/motion-dom/dist/es/render/utils/is-controlling-variants.mjs"() {
    init_is_animation_controls();
    init_is_variant_label();
    init_variant_props();
  }
});

// node_modules/motion-dom/dist/es/render/utils/motion-values.mjs
function updateMotionValuesFromProps(element, next, prev) {
  for (let key in next) {
    let nextValue = next[key], prevValue = prev[key];
    if (isMotionValue(nextValue))
      element.addValue(key, nextValue);
    else if (isMotionValue(prevValue))
      element.addValue(key, motionValue(nextValue, { owner: element }));
    else if (prevValue !== nextValue)
      if (element.hasValue(key)) {
        let existingValue = element.getValue(key);
        existingValue.liveStyle === !0 ? existingValue.jump(nextValue) : existingValue.hasAnimated || existingValue.set(nextValue);
      } else {
        let latestValue = element.getStaticValue(key);
        element.addValue(key, motionValue(latestValue !== void 0 ? latestValue : nextValue, { owner: element }));
      }
  }
  for (let key in prev)
    next[key] === void 0 && element.removeValue(key);
  return next;
}
var init_motion_values = __esm({
  "node_modules/motion-dom/dist/es/render/utils/motion-values.mjs"() {
    init_value();
    init_is_motion_value();
  }
});

// node_modules/motion-dom/dist/es/render/VisualElement.mjs
var propEventHandlers, VisualElement, init_VisualElement = __esm({
  "node_modules/motion-dom/dist/es/render/VisualElement.mjs"() {
    init_es();
    init_MotionNode();
    init_accelerated_values();
    init_registry();
    init_microtask();
    init_models();
    init_complex();
    init_animatable_none();
    init_is_motion_value();
    init_feature_definitions();
    init_store();
    init_is_controlling_variants();
    init_keys_transform();
    init_motion_values();
    init_reduced_motion();
    init_state2();
    init_frame();
    propEventHandlers = [
      "AnimationStart",
      "AnimationComplete",
      "Update",
      "BeforeLayoutMeasure",
      "LayoutMeasure",
      "LayoutAnimationStart",
      "LayoutAnimationComplete"
    ], VisualElement = class extends MotionNode {
      /**
       * This method takes React props and returns found MotionValues. For example, HTML
       * MotionValues will be found within the style prop, whereas for Three.js within attribute arrays.
       *
       * This isn't an abstract method as it needs calling in the constructor, but it is
       * intended to be one.
       */
      scrapeMotionValuesFromProps(_props, _prevProps, _visualElement) {
        return {};
      }
      constructor({ parent, props, presenceContext, reducedMotionConfig, skipAnimations, blockInitialAnimation, visualState }, options = {}) {
        super(), this.children = /* @__PURE__ */ new Set(), this.shouldReduceMotion = null, this.shouldSkipAnimations = !1, this.features = {}, this.prevMotionValues = {}, this.events = {}, this.propEventSubscriptions = {}, this.scheduleRender = () => {
          this.current && (this.requestFlush(), this.isAllPending = !0);
        }, this.notifyUpdate = () => this.notify("Update", this.latestValues), this.renderNow = () => this.render();
        let { latestValues, motionValues } = visualState;
        this.latestValues = latestValues, this.baseTarget = { ...latestValues }, this.initialValues = props.initial ? { ...latestValues } : {}, this.parent = parent, this.props = props, this.presenceContext = presenceContext, this.depth = parent ? parent.depth + 1 : 0, this.reducedMotionConfig = reducedMotionConfig, this.skipAnimationsConfig = skipAnimations, this.options = options, this.blockInitialAnimation = !!blockInitialAnimation, this.isControllingVariants = isControllingVariants(props), this.isVariantNode = isVariantNode(props), this.isVariantNode && (this.variantChildren = /* @__PURE__ */ new Set()), this.manuallyAnimateOnMount = !!(parent && parent.current);
        let initialMotionValues = this.scrapeMotionValuesFromProps(props, {}, this);
        for (let key in initialMotionValues) {
          let value = initialMotionValues[key];
          key !== "willChange" && latestValues[key] !== void 0 && isMotionValue(value) && (motionValues && value.get() !== motionValues[key] ? latestValues[key] = value.get() : value.set(latestValues[key]));
        }
      }
      mount(instance) {
        let presence = this.presenceContext;
        if (this.hasBeenMounted && presence?.isPresent !== !1 && !presence?.keepValuesOnRemount)
          for (let key in this.initialValues)
            this.values.get(key)?.jump(this.initialValues[key]), this.latestValues[key] = this.initialValues[key];
        if (this.current = instance, nodeStore.set(instance, this), this.projection?.instance || this.projection?.mount(instance), this.isVariantNode && !this.isControllingVariants) {
          let node = this;
          do
            node = node.props.inherit !== !1 && node.parent;
          while (node && !node.isVariantNode);
          if (node) {
            let { variantChildren } = node;
            variantChildren.add(this), this.removeFromVariantTree = () => variantChildren.delete(this);
          }
        }
        this.values.forEach((value, key) => this.bindValue(key, value)), this.hasBeenMounted && this.scheduleRender();
        let { reducedMotionConfig } = this;
        this.shouldReduceMotion = reducedMotionConfig !== "never" && (reducedMotionConfig === "always" || (hasReducedMotionListener.current || initPrefersReducedMotion(), prefersReducedMotion.current)), this.shouldSkipAnimations = this.skipAnimationsConfig ?? !1, this.parent?.addChild(this), this.update(this.props, this.presenceContext), this.hasBeenMounted = !0;
      }
      unmount() {
        this.projection?.unmount(), cancelFrame(this.notifyUpdate);
        for (let key in this.bindings) {
          let binding = this.bindings[key];
          binding && this.stop(binding);
        }
        this.bindings = {}, this.shared = void 0, this.numPending = 0, this.isAllPending = !1, this.removeFromVariantTree?.(), this.parent?.removeChild(this);
        for (let key in this.events)
          this.events[key].clear();
        for (let key in this.features) {
          let feature = this.features[key];
          feature && (feature.unmount(), feature.isMounted = !1);
        }
        this.current = null;
      }
      addChild(child) {
        this.children.add(child), (this.enteringChildren || (this.enteringChildren = /* @__PURE__ */ new Set())).add(child);
      }
      removeChild(child) {
        this.children.delete(child), this.enteringChildren?.delete(child);
      }
      bindValue(key, value) {
        let accelerate = value?.accelerate;
        if (accelerate?.bind && acceleratedValues.has(key) && this.current instanceof HTMLElement) {
          this.unbind(key), this.values.set(key, value);
          let latest = value.get();
          latest !== void 0 && (this.latestValues[key] = latest), this.bindings[key] = {
            stop: accelerate.bind(this.current, key, accelerate)
          };
          return;
        }
        if (this.isSilent = !0, super.bindValue(key, value), this.isSilent = !1, value && typeof window < "u" && window.MotionCheckAppearSync) {
          let binding = this.bindings[key];
          if (binding) {
            let { stop } = binding, removeSyncCheck = window.MotionCheckAppearSync(this, key, value);
            binding.stop = () => {
              stop?.(), removeSyncCheck?.();
            };
          }
        }
      }
      hasValue(key) {
        return this.values.has(key);
      }
      getStaticValue(key) {
        return this.latestValues[key];
      }
      /**
       * Set the latest value of a key without a motion value. It's written
       * by the next render.
       */
      setStaticValue(key, value) {
        this.latestValues[key] = value;
      }
      /**
       * Keys that have a latest value but no motion value are bound when
       * they're first rendered.
       */
      queueAll(test3) {
        if (!test3)
          for (let key in this.latestValues)
            this.bindings[key] || this.bindValue(key);
        super.queueAll(test3);
      }
      onChange(key) {
        this.props.onUpdate && frame.preRender(this.notifyUpdate), this.projection && transformProps.has(key) && (this.projection.isTransformDirty = !0);
      }
      sortNodePosition(other) {
        return !this.current || !other.current || !this.sortInstanceNodePosition || this.type !== other.type ? 0 : this.sortInstanceNodePosition(this.current, other.current);
      }
      updateFeatures() {
        let key = "animation";
        for (key in featureDefinitions) {
          let featureDefinition = featureDefinitions[key];
          if (!featureDefinition)
            continue;
          let { isEnabled, Feature: FeatureConstructor } = featureDefinition;
          if (!this.features[key] && FeatureConstructor && isEnabled(this.props) && (this.features[key] = new FeatureConstructor(this)), this.features[key]) {
            let feature = this.features[key];
            feature.isMounted ? feature.update() : (feature.mount(), feature.isMounted = !0);
          }
        }
      }
      /**
       * Measure the current viewport box with or without transforms.
       * Only measures axis-aligned boxes, rotate and skew must be manually
       * removed with a re-render to work.
       */
      measureViewportBox() {
        return this.current ? this.measureInstanceViewportBox(this.current, this.props) : createBox();
      }
      /**
       * Update the provided props. Ensure any newly-added motion values are
       * added to our map, old ones removed, and listeners updated.
       */
      update(props, presenceContext) {
        let { transformTemplate, onUpdate } = this.props;
        (props.transformTemplate || transformTemplate) && this.current && (this.requestFlush(), this.queueAll()), (props.transformTemplate && !transformTemplate || props.onUpdate && !onUpdate) && transformGroups.get(this.current)?.demote(), this.prevProps = this.props, this.props = props, this.prevPresenceContext = this.presenceContext, this.presenceContext = presenceContext;
        for (let i = 0; i < propEventHandlers.length; i++) {
          let key = propEventHandlers[i], listener = props["on" + key];
          this.propEventSubscriptions[key]?.(), this.propEventSubscriptions[key] = listener ? this.on(key, listener) : void 0;
        }
        this.prevMotionValues = updateMotionValuesFromProps(this, this.scrapeMotionValuesFromProps(props, this.prevProps || {}, this), this.prevMotionValues), this.handleChildMotionValue?.();
      }
      getProps() {
        return this.props;
      }
      /**
       * Returns the variant definition with a given name.
       */
      getVariant(name) {
        return this.props.variants?.[name];
      }
      /**
       * Returns the defined default transition on this component.
       */
      getDefaultTransition() {
        return this.props.transition;
      }
      getTransformPagePoint() {
        return this.props.transformPagePoint;
      }
      getValue(key, defaultValue) {
        return this.props.values?.[key] || super.getValue(key, defaultValue);
      }
      /**
       * If we're trying to animate to a previously unencountered value,
       * we need to check for it in our state and as a last resort read it
       * directly from the instance (which might have performance implications).
       */
      readValue(key, target) {
        let value = this.latestValues[key] !== void 0 || !this.current ? this.latestValues[key] : this.getBaseTargetFromProps(this.props, key) ?? this.readValueFromInstance(this.current, key, this.options);
        return value != null && (typeof value == "string" && (isNumericalString(value) || isZeroValueString(value)) ? value = parseFloat(value) : (
          /**
           * If the value as read isn't animatable (e.g. "none") but
           * the target is, derive an animatable none from the target.
           * A value is animatable if it's a number or contains a
           * number or color, which is cheaper to check than trying
           * every value type in turn.
           */
          typeof value != "number" && !complex.test(value) && complex.test(target) && (value = getAnimatableNone2(key, target))
        ), this.setBaseTarget(key, isMotionValue(value) ? value.get() : value)), isMotionValue(value) ? value.get() : value;
      }
      /**
       * Set the base target to later animate back to. This is currently
       * only hydrated on creation and when we first read a value.
       */
      setBaseTarget(key, value) {
        this.baseTarget[key] = value;
      }
      on(eventName, callback) {
        return (this.events[eventName] || (this.events[eventName] = new SubscriptionManager())).add(callback);
      }
      notify(eventName, ...args) {
        this.events[eventName]?.notify(...args);
      }
      scheduleRenderMicrotask() {
        microtask.render(this.renderNow);
      }
    };
  }
});

// node_modules/motion-dom/dist/es/render/dom/DOMVisualElement.mjs
var DOMVisualElement, init_DOMVisualElement = __esm({
  "node_modules/motion-dom/dist/es/render/dom/DOMVisualElement.mjs"() {
    init_is_motion_value();
    init_DOMKeyframesResolver();
    init_style();
    init_VisualElement();
    DOMVisualElement = class extends VisualElement {
      /**
       * Declared rather than implicit, as the implicit constructor compiles
       * to super(...arguments), which is slow to run per element.
       */
      constructor(options, renderOptions) {
        super(options, renderOptions), this.KeyframeResolver = DOMKeyframesResolver;
      }
      sortInstanceNodePosition(a, b) {
        return a.compareDocumentPosition(b) & 2 ? 1 : -1;
      }
      getBaseTargetFromProps(props, key) {
        let style = props.style;
        return style ? style[key] : void 0;
      }
      /**
       * A transformTemplate is called even when no transform is set.
       */
      queueAll(test3) {
        super.queueAll(test3), this.props.transformTemplate && this.queue(getTransformRender(this.current, this));
      }
      /**
       * Projection styles are written over the values, after any of them
       * is written.
       */
      flush() {
        this.projection?.prepareFlush(this), super.flush(), this.current && this.projection?.applyProjectionStyles(this.current.style, this.props.style);
      }
      handleChildMotionValue() {
        this.childSubscription && (this.childSubscription(), delete this.childSubscription);
        let { children } = this.props;
        isMotionValue(children) && (this.childSubscription = children.on("change", (latest) => {
          this.current && (this.current.textContent = `${latest}`);
        }));
      }
    };
  }
});

// node_modules/motion-dom/dist/es/render/Feature.mjs
var Feature, init_Feature = __esm({
  "node_modules/motion-dom/dist/es/render/Feature.mjs"() {
    Feature = class {
      constructor(node) {
        this.isMounted = !1, this.node = node;
      }
      update() {
      }
    };
  }
});

// node_modules/motion-dom/dist/es/render/utils/is-forced-motion-value.mjs
function isForcedMotionValue(key, { layout: layout2, layoutId }) {
  return transformProps.has(key) || key.startsWith("origin") || (layout2 || layoutId !== void 0) && (!!scaleCorrectors[key] || key === "opacity");
}
var init_is_forced_motion_value = __esm({
  "node_modules/motion-dom/dist/es/render/utils/is-forced-motion-value.mjs"() {
    init_keys_transform();
    init_scale_correction();
  }
});

// node_modules/motion-dom/dist/es/render/html/utils/scrape-motion-values.mjs
function scrapeMotionValuesFromProps(props, prevProps, visualElement) {
  let style = props.style, prevStyle = prevProps?.style, newValues = {};
  if (!style)
    return newValues;
  for (let key in style)
    (isMotionValue(style[key]) || prevStyle && isMotionValue(prevStyle[key]) || isForcedMotionValue(key, props) || visualElement?.getValue(key)?.liveStyle !== void 0) && (newValues[key] = style[key]);
  return newValues;
}
var init_scrape_motion_values = __esm({
  "node_modules/motion-dom/dist/es/render/html/utils/scrape-motion-values.mjs"() {
    init_is_motion_value();
    init_is_forced_motion_value();
  }
});

// node_modules/motion-dom/dist/es/render/html/HTMLVisualElement.mjs
function getComputedStyle2(element) {
  return window.getComputedStyle(element);
}
var HTMLVisualElement, init_HTMLVisualElement = __esm({
  "node_modules/motion-dom/dist/es/render/html/HTMLVisualElement.mjs"() {
    init_is_css_variable();
    init_keys_transform();
    init_parse_transform();
    init_measure_viewport_box();
    init_DOMVisualElement();
    init_style();
    init_scrape_motion_values();
    HTMLVisualElement = class extends DOMVisualElement {
      /**
       * Declared rather than implicit, as the implicit constructor compiles
       * to super(...arguments), which is slow to run per element.
       */
      constructor(options, renderOptions) {
        super(options, renderOptions), this.type = "html", this.bind = addStyleValue;
      }
      mount(instance) {
        super.mount(instance);
      }
      readValueFromInstance(instance, key) {
        if (transformProps.has(key))
          return this.projection?.isProjecting ? defaultTransformValue(key) : readTransformValue(instance, key);
        {
          let computedStyle = getComputedStyle2(instance), value = (isCSSVariableName(key) ? computedStyle.getPropertyValue(key) : computedStyle[key]) || 0;
          return typeof value == "string" ? value.trim() : value;
        }
      }
      measureInstanceViewportBox(instance, { transformPagePoint }) {
        return measureViewportBox(instance, transformPagePoint);
      }
      scrapeMotionValuesFromProps(props, prevProps, visualElement) {
        return scrapeMotionValuesFromProps(props, prevProps, visualElement);
      }
    };
  }
});

// node_modules/motion-dom/dist/es/render/svg/utils/scrape-motion-values.mjs
function scrapeMotionValuesFromProps2(props, prevProps, visualElement) {
  let newValues = scrapeMotionValuesFromProps(props, prevProps, visualElement);
  for (let key in props)
    if (key !== "children" && (isMotionValue(props[key]) || isMotionValue(prevProps[key]))) {
      let targetKey = transformPropOrder.indexOf(key) !== -1 ? "attr" + key.charAt(0).toUpperCase() + key.substring(1) : key;
      newValues[targetKey] = props[key];
    }
  return newValues;
}
var init_scrape_motion_values2 = __esm({
  "node_modules/motion-dom/dist/es/render/svg/utils/scrape-motion-values.mjs"() {
    init_is_motion_value();
    init_keys_transform();
    init_scrape_motion_values();
  }
});

// node_modules/motion-dom/dist/es/render/svg/SVGVisualElement.mjs
var SVGVisualElement, init_SVGVisualElement = __esm({
  "node_modules/motion-dom/dist/es/render/svg/SVGVisualElement.mjs"() {
    init_keys_transform();
    init_models();
    init_svg();
    init_DOMVisualElement();
    init_parse_transform();
    init_scrape_motion_values2();
    SVGVisualElement = class extends DOMVisualElement {
      /**
       * Declared rather than implicit, as the implicit constructor compiles
       * to super(...arguments), which is slow to run per element.
       */
      constructor(options, renderOptions) {
        super(options, renderOptions), this.type = "svg", this.measureInstanceViewportBox = createBox, this.bind = addSVGValue;
      }
      getBaseTargetFromProps(props, key) {
        return transformProps.has(key) ? super.getBaseTargetFromProps(props, key) ?? defaultTransformValue(key) : props[key];
      }
      /**
       * An independent transform's origin is never read from the DOM, so it
       * starts from its latest or default value and renders on mount.
       */
      getDefaultValue(key) {
        return transformProps.has(key) ? this.latestValues[key] ?? defaultTransformValue(key) : void 0;
      }
      readValueFromInstance(instance, key) {
        return readSVGValue(instance, key);
      }
      scrapeMotionValuesFromProps(props, prevProps, visualElement) {
        return scrapeMotionValuesFromProps2(props, prevProps, visualElement);
      }
    };
  }
});

// node_modules/motion-dom/dist/es/render/utils/shallow-compare.mjs
function shallowCompare(next, prev) {
  if (!Array.isArray(prev))
    return !1;
  let prevLength = prev.length;
  if (prevLength !== next.length)
    return !1;
  for (let i = 0; i < prevLength; i++)
    if (prev[i] !== next[i])
      return !1;
  return !0;
}
var init_shallow_compare = __esm({
  "node_modules/motion-dom/dist/es/render/utils/shallow-compare.mjs"() {
  }
});

// node_modules/motion-dom/dist/es/render/utils/animation-state.mjs
function createAnimationState(visualElement) {
  let animate = (animations) => Promise.all(animations.map(({ animation, options }) => animateVisualElement(visualElement, animation, options))), state = createState(), isInitialRender = !0, wasReset = !1;
  function animateChanges(changedActiveType) {
    let { props, parent, manuallyAnimateOnMount } = visualElement, { initial } = props, isMounting = isInitialRender || wasReset, animations = [], resolveInitial = (definition = initial) => typeof definition != "boolean" && resolveVariant(visualElement, Array.isArray(definition) ? definition[0] : definition, visualElement.presenceContext?.custom) || void 0, removedKeys, encounteredKeys = {}, removedVariantIndex = 1 / 0, source = visualElement;
    do
      source = source.props.inherit !== !1 && source.parent;
    while (source && !source.isControllingVariants);
    let initialOut = isMounting && getOutTransition(resolveInitial(initial ?? (source && source.props.initial))?.transition);
    if (reversePriorityOrder.forEach((type, i) => {
      let typeState = state[type], ownProp = props[type], inheritedProp = source && source.props[type], prop = ownProp !== void 0 ? ownProp : isVariantLabel(inheritedProp) || inheritedProp === !1 ? inheritedProp : void 0, propIsVariant = isVariantLabel(prop), activeDelta = type === changedActiveType ? typeState.isActive : null, isInherited = propIsVariant && ownProp === void 0 && !(isMounting && manuallyAnimateOnMount);
      if (typeState.protectedKeys = encounteredKeys, !typeState.isActive && activeDelta === null || !prop && !typeState.prevProp || isAnimationControls(prop) || typeof prop == "boolean")
        return;
      if (activeDelta === !1 && (removedVariantIndex = i), type === "exit" && typeState.isActive && activeDelta !== !0) {
        encounteredKeys = {
          ...encounteredKeys,
          ...typeState.prevResolvedValues
        };
        return;
      }
      let variantDidChange = checkVariantsDidChange(typeState.prevProp, prop), shouldAnimateType = variantDidChange || propIsVariant && (activeDelta && !isInherited || i > removedVariantIndex), handledRemovedValues = !1, definitionList = Array.isArray(prop) ? prop : [prop], resolvedValues = {}, out;
      if (activeDelta !== !1)
        for (let definition of definitionList) {
          let { transition, transitionEnd, ...target } = resolveVariant(visualElement, definition, getTypeCustom(visualElement, type)) || {};
          Object.assign(resolvedValues, target, transitionEnd), out = getOutTransition(transition) || out;
        }
      let { prevResolvedValues } = typeState;
      typeState.protectedKeys = { ...encounteredKeys };
      for (let key in { ...prevResolvedValues, ...resolvedValues }) {
        if (key in encounteredKeys)
          continue;
        let next = resolvedValues[key], prev = prevResolvedValues[key], valueHasChanged = Array.isArray(next) && Array.isArray(prev) ? !shallowCompare(next, prev) || variantDidChange : next !== prev, outTransition;
        if (valueHasChanged && next == null)
          removedKeys || (removedKeys = /* @__PURE__ */ new Map()), removedKeys.has(key) || removedKeys.set(key, typeState.prevOut);
        else if (valueHasChanged || next !== void 0 && removedKeys?.has(key)) {
          shouldAnimateType = !0, outTransition = removedKeys?.get(key) || initialOut, removedKeys?.delete(key) && (handledRemovedValues = !0), typeState.needsAnimating[key] = !0;
          let motionValue2 = visualElement.getValue(key);
          motionValue2 && (motionValue2.liveStyle = !1);
        } else
          typeState.protectedKeys[key] = !0;
        typeState.out[key] = outTransition;
      }
      if (typeState.prevProp = prop, typeState.prevResolvedValues = resolvedValues, typeState.prevOut = out, typeState.isActive && (encounteredKeys = { ...encounteredKeys, ...resolvedValues }), shouldAnimateType && (!(isInherited && variantDidChange) || handledRemovedValues))
        for (let animation of definitionList) {
          let options = { type };
          if (typeof animation == "string" && isMounting && manuallyAnimateOnMount && parent?.enteringChildren) {
            let delayChildren = resolveVariant(parent, animation)?.transition?.delayChildren;
            options.delay = calcChildStagger(parent.enteringChildren, visualElement, delayChildren);
          }
          animations.push({ animation, options });
        }
    }), removedKeys?.size) {
      let fallbackAnimation = {}, resolvedInitial = resolveInitial(), fallbackTransition = resolvedInitial?.transition;
      removedKeys.forEach((outTransition, key) => {
        outTransition && (fallbackTransition = {
          ...fallbackTransition || visualElement.getDefaultTransition(),
          [key]: outTransition
        });
        let motionValue2 = visualElement.getValue(key);
        motionValue2 && (motionValue2.liveStyle = !0);
        let fromInitial = resolvedInitial && !Array.isArray(initial) ? resolvedInitial[key] : void 0, fromProps = visualElement.getBaseTargetFromProps(props, key);
        fallbackAnimation[key] = (fromInitial !== void 0 ? fromInitial : fromProps !== void 0 && !isMotionValue(fromProps) ? fromProps : visualElement.initialValues[key] === void 0 ? visualElement.baseTarget[key] : void 0) ?? null;
      }), fallbackTransition && (fallbackAnimation.transition = fallbackTransition), animations.push({ animation: fallbackAnimation });
    }
    let blockAnimation = isMounting && visualElement.blockInitialAnimation || isInitialRender && !manuallyAnimateOnMount && (props.initial === !1 || props.initial === props.animate);
    return isInitialRender = wasReset = !1, !blockAnimation && animations.length ? animate(animations) : Promise.resolve();
  }
  function setActive(type, isActive) {
    if (state[type].isActive === isActive)
      return Promise.resolve();
    visualElement.variantChildren?.forEach((child) => child.animationState?.setActive(type, isActive)), state[type].isActive = isActive;
    let animations = animateChanges(type);
    for (let key in state)
      state[key].protectedKeys = empty;
    return animations;
  }
  return {
    animateVisualElement,
    setTarget,
    animateChanges,
    setActive,
    /**
     * Allows tests to inject a mocked animate function.
     * @internal
     */
    setAnimateFunction: (makeAnimator) => {
      animate = makeAnimator(visualElement);
    },
    getState: () => state,
    reset: () => {
      state = createState(), wasReset = !0;
    }
  };
}
function checkVariantsDidChange(prev, next) {
  return typeof next == "string" ? next !== prev : Array.isArray(next) ? !shallowCompare(next, prev) : !1;
}
function createState() {
  let state = {};
  for (let type of variantPriorityOrder)
    state[type] = {
      isActive: type === "animate",
      protectedKeys: empty,
      needsAnimating: {},
      prevResolvedValues: empty,
      out: {}
    };
  return state;
}
var reversePriorityOrder, empty, getOutTransition, init_animation_state = __esm({
  "node_modules/motion-dom/dist/es/render/utils/animation-state.mjs"() {
    init_visual_element();
    init_calc_child_stagger();
    init_is_motion_value();
    init_is_animation_controls();
    init_is_variant_label();
    init_resolve_dynamic_variants();
    init_setters();
    init_shallow_compare();
    init_variant_props();
    reversePriorityOrder = [...variantPriorityOrder].reverse(), empty = {}, getOutTransition = (transition) => transition?.out === !0 ? transition : transition?.out;
  }
});

// node_modules/motion-dom/dist/es/render/utils/build-props.mjs
function buildVisualProps(getRender, latestValues, props, tagName) {
  let attrs = {}, element = {
    style: Object.create(styleTarget),
    attrs,
    tagName,
    ownerSVGElement: tagName && null,
    /**
     * A framework takes the dash attributes by their camel case
     * names.
     */
    setAttribute: (name, value) => attrs[name.replace(/^stroke-d/, "strokeD")] = value,
    removeAttribute: (name) => delete attrs[name]
  }, node = { latestValues, getProps: () => props };
  for (let key in latestValues) {
    let render = getRender(element, node, key);
    render.shared || render();
  }
  props.transformTemplate && getTransformRender(element, node);
  for (let name in node.shared)
    node.shared[name]();
  return element;
}
var styleTarget, init_build_props = __esm({
  "node_modules/motion-dom/dist/es/render/utils/build-props.mjs"() {
    init_style();
    styleTarget = {
      setProperty(name, value) {
        this[name] = value;
      }
    };
  }
});

// node_modules/motion-dom/dist/es/render/svg/utils/get-render.mjs
var getSVGRender, init_get_render = __esm({
  "node_modules/motion-dom/dist/es/render/svg/utils/get-render.mjs"() {
    init_style();
    init_svg();
    init_build_attrs();
    getSVGRender = (element, node, key) => (element.tagName === "svg" ? key !== "viewBox" : cssStyleProperties.includes(key)) ? getStyleRender(element, node, key) : getSVGValueRender(element, node, key);
  }
});

// node_modules/motion-dom/dist/es/index.mjs
var init_es2 = __esm({
  "node_modules/motion-dom/dist/es/index.mjs"() {
    init_resolve_transition();
    init_data_id();
    init_style();
    init_microtask();
    init_measure_node();
    init_component();
    init_hover();
    init_PanSession();
    init_press();
    init_is_primary_pointer();
    init_is_html_element();
    init_value();
    init_spring_value();
    init_is_motion_value();
    init_Feature();
    init_HTMLVisualElement();
    init_SVGVisualElement();
    init_feature_definitions();
    init_animation_state();
    init_is_animation_controls();
    init_is_controlling_variants();
    init_is_forced_motion_value();
    init_is_variant_label();
    init_resolve_dynamic_variants();
    init_resolve_variants();
    init_variant_props();
    init_reduced_motion();
    init_add_dom_event();
    init_add_pointer_event();
    init_event_info();
    init_resolve_motion_value();
    init_HTMLProjectionNode();
    init_root();
    init_state();
    init_build_props();
    init_get_render();
    init_scrape_motion_values();
    init_scrape_motion_values2();
    init_frame();
    init_state2();
  }
});

// node_modules/framer-motion/dist/es/components/AnimatePresence/use-presence.mjs
import { useContext as useContext2, useId as useId3, useEffect as useEffect3, useCallback as useCallback2 } from "react";
function usePresence(subscribe = !0) {
  let context = useContext2(PresenceContext);
  if (context === null)
    return [!0, null];
  let { isPresent, onExitComplete, register } = context, id3 = useId3();
  useEffect3(() => {
    if (subscribe)
      return register(id3);
  }, [subscribe]);
  let safeToRemove = useCallback2(() => subscribe && onExitComplete && onExitComplete(id3), [id3, onExitComplete, subscribe]);
  return !isPresent && onExitComplete ? [!1, safeToRemove] : [!0];
}
var init_use_presence = __esm({
  "node_modules/framer-motion/dist/es/components/AnimatePresence/use-presence.mjs"() {
    "use client";
    init_PresenceContext();
  }
});

// node_modules/framer-motion/dist/es/context/SwitchLayoutGroupContext.mjs
import { createContext as createContext6 } from "react";
var SwitchLayoutGroupContext, init_SwitchLayoutGroupContext = __esm({
  "node_modules/framer-motion/dist/es/context/SwitchLayoutGroupContext.mjs"() {
    "use client";
    SwitchLayoutGroupContext = /* @__PURE__ */ createContext6({});
  }
});

// node_modules/framer-motion/dist/es/gestures/drag/early-press.mjs
function watchEarlyPresses() {
  return typeof window > "u" ? release3 : (listen("addEventListener"), () => {
    listen("removeEventListener"), release3();
  });
}
var earlyPress, press2, release3, events, listen, init_early_press = __esm({
  "node_modules/framer-motion/dist/es/gestures/drag/early-press.mjs"() {
    init_es2();
    press2 = (event) => {
      earlyPress = isPrimaryPointer(event) ? event : void 0;
    }, release3 = () => {
      earlyPress = void 0;
    }, events = {
      pointerdown: press2,
      pointerup: release3,
      pointercancel: release3
    }, listen = (method) => {
      for (let name in events)
        window[method](name, events[name], !0);
    };
  }
});

// node_modules/framer-motion/dist/es/gestures/drag/index.mjs
var DragGesture, init_drag = __esm({
  "node_modules/framer-motion/dist/es/gestures/drag/index.mjs"() {
    init_es2();
    init_es();
    init_early_press();
    DragGesture = class extends Feature {
      constructor(node) {
        super(node), this.removeGroupControls = noop, this.removeListeners = noop, this.controls = new VisualElementDragControls(node);
      }
      mount() {
        let { dragControls } = this.node.getProps();
        dragControls && (this.removeGroupControls = dragControls.subscribe(this.controls)), this.removeListeners = this.controls.addListeners() || noop;
        let { current } = this.node;
        earlyPress && current?.contains(earlyPress.target) && this.controls.press(earlyPress);
      }
      update() {
        let { dragControls, drag: drag2 } = this.node.getProps(), { dragControls: prevDragControls, drag: prevDrag } = this.node.prevProps || {};
        dragControls !== prevDragControls && (this.removeGroupControls(), dragControls && (this.removeGroupControls = dragControls.subscribe(this.controls))), prevDrag && !drag2 && this.controls.stop(void 0, void 0, prevDrag);
      }
      unmount() {
        this.removeGroupControls(), this.removeListeners(), this.controls.isDragging || this.controls.endPanSession();
      }
    };
  }
});

// node_modules/framer-motion/dist/es/gestures/pan/index.mjs
var asyncHandler, PanGesture, init_pan = __esm({
  "node_modules/framer-motion/dist/es/gestures/pan/index.mjs"() {
    init_es2();
    asyncHandler = (handler) => (event, info) => {
      handler && frame.update(() => handler(event, info), !1, !0);
    }, PanGesture = class extends Feature {
      onPointerDown(pointerDownEvent) {
        this.session = new PanSession(pointerDownEvent, this.createPanHandlers(), {
          transformPagePoint: this.node.getTransformPagePoint(),
          // Fixes https://github.com/motiondivision/motion/issues/2270
          contextWindow: this.node.current?.ownerDocument.defaultView
        });
      }
      createPanHandlers() {
        let { onPanSessionStart, onPanStart, onPan, onPanEnd } = this.node.getProps();
        return {
          onSessionStart: asyncHandler(onPanSessionStart),
          onStart: asyncHandler(onPanStart),
          onMove: asyncHandler(onPan),
          onEnd: (event, info) => {
            delete this.session, onPanEnd && frame.postRender(() => onPanEnd(event, info));
          }
        };
      }
      mount() {
        this.removePointerDownListener = addPointerEvent(this.node.current, "pointerdown", (event) => this.onPointerDown(event));
      }
      update() {
        this.session?.updateHandlers(this.createPanHandlers());
      }
      unmount() {
        this.removePointerDownListener(), this.session?.end();
      }
    };
  }
});

// node_modules/framer-motion/dist/es/motion/features/drag.mjs
var drag, init_drag2 = __esm({
  "node_modules/framer-motion/dist/es/motion/features/drag.mjs"() {
    init_drag();
    init_pan();
    drag = {
      pan: {
        Feature: PanGesture
      },
      drag: {
        Feature: DragGesture
      }
    };
  }
});

// node_modules/framer-motion/dist/es/motion/features/layout/MeasureLayout.mjs
import { jsx as jsx6 } from "react/jsx-runtime";
import { Component as Component2, useContext as useContext9 } from "react";
var hasTakenAnySnapshot, layoutOptions, switchLayoutId, nodeOf, MeasureLayoutWithContext, init_MeasureLayout = __esm({
  "node_modules/framer-motion/dist/es/motion/features/layout/MeasureLayout.mjs"() {
    "use client";
    init_es2();
    hasTakenAnySnapshot = !1, layoutOptions = ({ layout: layout2, layoutDependency, layoutAnchor }) => ({
      layout: layout2,
      layoutDependency,
      layoutAnchor,
      animationType: typeof layout2 == "string" ? layout2 : "both"
    }), switchLayoutId = (projection, layoutId) => {
      let { snapshot } = projection, stack = projection.getStack();
      stack?.remove(projection);
      let lead = stack?.lead;
      if (stack?.prevLead === projection && lead.resumeFrom === projection && (lead.resumeFrom = lead.currentAnimation = projection.resumingFrom = void 0), projection.options.layoutId = layoutId, !layoutId) {
        projection.needsShow = !0;
        return;
      }
      return projection.root.registerSharedNode(layoutId, projection), () => {
        let { resumeFrom } = projection;
        resumeFrom?.isPresent !== !1 && projection.getStack().members.includes(resumeFrom) && (resumeFrom.hide(), projection.resumeFrom = void 0, projection.snapshot = snapshot);
      };
    }, nodeOf = ({ projection }) => projection?.isMeasureOnly ? void 0 : projection, MeasureLayoutWithContext = class extends Component2 {
      /**
       * This only mounts projection nodes for components that
       * need measuring, we might want to do it for all components
       * in order to incorporate transforms
       */
      componentDidMount() {
        this.attach();
      }
      /**
       * Set a projection node up, when this mounts or when the node is made
       * later.
       */
      attach() {
        let { visualElement, layoutGroup, switchLayoutGroup, layoutId } = this.props, projection = nodeOf(visualElement);
        globalProjectionState.hasEverUpdated = !0, projection && projection !== this.node && (this.node = projection, layoutGroup.group?.add(projection), layoutId && switchLayoutGroup?.register?.(projection), hasTakenAnySnapshot && projection.root.didUpdate(), projection.options.layoutId !== layoutId && switchLayoutId(projection, layoutId)?.(), projection.addEventListener("animationComplete", () => this.safeToRemove()), projection.setOptions({
          ...layoutOptions(this.props),
          onExitComplete: () => this.safeToRemove()
        }));
      }
      getSnapshotBeforeUpdate(prevProps) {
        let { layoutDependency, layoutId, drag: drag2, isPresent } = this.props;
        this.attach();
        let projection = this.node;
        return projection && (projection.isPresent = isPresent, this.takeOver = prevProps.layoutId !== layoutId ? (projection.willUpdate(), switchLayoutId(projection, layoutId)) : void 0, projection.setOptions(layoutOptions(this.props)), hasTakenAnySnapshot = !0, drag2 || prevProps.layoutDependency !== layoutDependency || layoutDependency === void 0 || prevProps.isPresent !== isPresent ? projection.willUpdate() : this.safeToRemove(), prevProps.isPresent !== isPresent && (isPresent ? projection.promote() : projection.relegate() || frame.postRender(() => {
          projection.getStack()?.members.length || this.safeToRemove();
        }))), null;
      }
      componentDidUpdate() {
        let projection = this.node;
        projection && (this.takeOver?.(), projection.root.didUpdate(), microtask.postRender(() => {
          !projection.currentAnimation && projection.isLead() && this.safeToRemove();
        }));
      }
      componentWillUnmount() {
        let { layoutGroup, switchLayoutGroup: promoteContext } = this.props, projection = this.node;
        hasTakenAnySnapshot = !0, projection && (projection.scheduleCheckAfterUnmount(), layoutGroup.group?.remove(projection), promoteContext?.deregister?.(projection), this.node = void 0);
      }
      safeToRemove() {
        this.props.safeToRemove?.();
      }
      render() {
        return null;
      }
    };
  }
});

// node_modules/framer-motion/dist/es/motion/features/drag-measure.mjs
var drag_measure_exports = {};
__export(drag_measure_exports, {
  dragMeasure: () => dragMeasure
});
var DragProjectionNode, dragMeasure, init_drag_measure = __esm({
  "node_modules/framer-motion/dist/es/motion/features/drag-measure.mjs"() {
    init_es2();
    init_drag();
    init_drag2();
    DragProjectionNode = {
      create(visualElement, props) {
        !visualElement.projection && (props.drag || props.dragControls) && createDragMeasureNode(visualElement, visualElement.current || void 0);
      }
    }, dragMeasure = /* @__PURE__ */ Object.assign({}, drag, {
      drag: {
        Feature: DragGesture,
        ProjectionNode: DragProjectionNode
      }
    });
  }
});

// node_modules/framer-motion/dist/es/motion/features/layout-fetched.mjs
var layout_fetched_exports = {};
__export(layout_fetched_exports, {
  layout: () => layout
});
var layout, init_layout_fetched = __esm({
  "node_modules/framer-motion/dist/es/motion/features/layout-fetched.mjs"() {
    init_es2();
    init_MeasureLayout();
    layout = {
      layout: {
        ProjectionNode: HTMLProjectionNode,
        Lifecycle: MeasureLayoutWithContext
      }
    };
  }
});

// node_modules/framer-motion/dist/es/components/AnimatePresence/index.mjs
init_LayoutGroupContext();
import { jsx as jsx3, Fragment } from "react/jsx-runtime";
import { useMemo as useMemo2, useRef as useRef4, useState, useEffect as useEffect4, useContext as useContext3 } from "react";

// node_modules/framer-motion/dist/es/utils/use-constant.mjs
import { useRef } from "react";
function useConstant(init) {
  let ref = useRef(null);
  return ref.current === null && (ref.current = init()), ref.current;
}

// node_modules/framer-motion/dist/es/utils/use-isomorphic-effect.mjs
import { useLayoutEffect, useEffect } from "react";

// node_modules/framer-motion/dist/es/utils/is-browser.mjs
var isBrowser = typeof window < "u";

// node_modules/framer-motion/dist/es/utils/use-isomorphic-effect.mjs
var useIsomorphicLayoutEffect = isBrowser ? useLayoutEffect : useEffect;

// node_modules/framer-motion/dist/es/components/AnimatePresence/PresenceChild.mjs
init_PresenceContext();
import { jsx as jsx2 } from "react/jsx-runtime";
import * as React3 from "react";
import { useId as useId2, useRef as useRef3, useMemo } from "react";

// node_modules/framer-motion/dist/es/motion/features/definitions.mjs
init_es2();
var isInitialized = !1;
function isSet(name) {
  return !!this[name];
}
function getInitializedFeatureDefinitions() {
  if (isInitialized)
    return getFeatureDefinitions();
  let featureProps = {
    animation: ["variants", ...variantPriorityOrder],
    exit: ["exit"],
    drag: ["drag", "dragControls"],
    focus: ["whileFocus"],
    hover: ["whileHover", "onHoverStart", "onHoverEnd"],
    tap: ["whileTap", "onTap", "onTapStart", "onTapCancel"],
    pan: ["onPan", "onPanStart", "onPanSessionStart", "onPanEnd"],
    inView: ["whileInView", "onViewportEnter", "onViewportLeave"],
    layout: ["layout", "layoutId"]
  }, initialFeatureDefinitions = {};
  for (let key in featureProps) {
    let propsList = featureProps[key];
    initialFeatureDefinitions[key] = {
      isEnabled: (props) => propsList.some(isSet, props)
    };
  }
  return setFeatureDefinitions(initialFeatureDefinitions), isInitialized = !0, initialFeatureDefinitions;
}

// node_modules/framer-motion/dist/es/motion/features/load-features.mjs
function loadFeatures(features) {
  let featureDefinitions2 = getInitializedFeatureDefinitions();
  for (let key in features)
    featureDefinitions2[key] = {
      ...featureDefinitions2[key],
      ...features[key]
    };
}

// node_modules/framer-motion/dist/es/motion/features/animation/exit.mjs
init_es2();
var id2 = 0, ExitAnimationFeature = class extends Feature {
  constructor() {
    super(...arguments), this.id = id2++;
  }
  update() {
    let { presenceContext, animationState } = this.node;
    if (!presenceContext || !animationState)
      return;
    this.stop || (this.stop = presenceContext.register?.(this.id, this.node));
    let { isPresent, onExitComplete } = presenceContext;
    if (isPresent === !this.exit)
      return;
    if (isPresent) {
      if (this.exit === !0) {
        let { initial } = this.node.getProps();
        if (initial && !Array.isArray(initial)) {
          let { transition, transitionEnd, ...target } = resolveVariant(this.node, initial) || {};
          for (let key in target)
            this.node.getValue(key)?.jump(target[key]);
        }
        this.node.blockInitialAnimation = !1, animationState.reset(), animationState.animateChanges();
      } else
        animationState.setActive("exit", !1);
      this.exit = void 0;
      return;
    }
    let exit = this.exit = animationState.setActive("exit", !0);
    onExitComplete && exit.then(() => {
      this.exit === exit && (this.exit = !0, onExitComplete(this.id));
    });
  }
  mount() {
    this.update();
  }
  unmount() {
    this.stop?.(), this.stop = void 0;
  }
};

// node_modules/framer-motion/dist/es/motion/features/animation/load-exit.mjs
var isLoaded = !1, loadExitFeature = () => {
  isLoaded || (isLoaded = !0, loadFeatures({ exit: { Feature: ExitAnimationFeature } }));
};

// node_modules/framer-motion/dist/es/components/AnimatePresence/PopChild.mjs
init_es2();
import { jsx } from "react/jsx-runtime";
import * as React2 from "react";
import { useId, useRef as useRef2, useContext, useInsertionEffect } from "react";

// node_modules/framer-motion/dist/es/context/MotionConfigContext.mjs
import { createContext as createContext3 } from "react";
var MotionConfigContext = /* @__PURE__ */ createContext3({
  transformPagePoint: (p) => p,
  isStatic: !1,
  reducedMotion: "never"
});

// node_modules/framer-motion/dist/es/utils/use-composed-ref.mjs
import * as React from "react";
function setRef(ref, value) {
  if (typeof ref == "function")
    return ref(value);
  ref != null && (ref.current = value);
}
function composeRefs(...refs) {
  return (node) => {
    let hasCleanup = !1, cleanups = refs.map((ref) => {
      let cleanup = setRef(ref, node);
      return !hasCleanup && typeof cleanup == "function" && (hasCleanup = !0), cleanup;
    });
    if (hasCleanup)
      return () => {
        for (let i = 0; i < cleanups.length; i++) {
          let cleanup = cleanups[i];
          typeof cleanup == "function" ? cleanup() : setRef(refs[i], null);
        }
      };
  };
}
function useComposedRefs(...refs) {
  return React.useCallback(composeRefs(...refs), refs);
}

// node_modules/framer-motion/dist/es/components/AnimatePresence/PopChild.mjs
var measureScale = (element) => {
  let { width, height } = element?.getBoundingClientRect() || {};
  return [
    width / element?.offsetWidth || 1,
    height / element?.offsetHeight || 1
  ];
}, measurePoint = (element) => {
  let { left, top } = element.getBoundingClientRect(), node = element;
  for (; node = node.parentElement || node.parentNode?.host; ) {
    let { scrollLeft, scrollTop } = node;
    if (scrollLeft || scrollTop) {
      let [x2, y2] = measureScale(node);
      left += scrollLeft * x2, top += scrollTop * y2;
    }
    if (getComputedStyle(node).position === "fixed")
      break;
  }
  let [x, y] = measureScale(element.offsetParent);
  return [left / x, top / y];
}, PopChildMeasure = class extends React2.Component {
  getSnapshotBeforeUpdate(prevProps) {
    let element = this.props.getElement();
    if (isHTMLElement(element) && prevProps.isPresent && !this.props.isPresent && this.props.pop !== !1) {
      let parent = element.offsetParent, parentWidth = isHTMLElement(parent) && parent.offsetWidth || 0, parentHeight = isHTMLElement(parent) && parent.offsetHeight || 0, computedStyle = getComputedStyle(element), size = this.props.sizeRef.current;
      size.height = parseFloat(computedStyle.height), size.width = parseFloat(computedStyle.width), size.top = element.offsetTop, size.left = element.offsetLeft, size.right = parentWidth - size.width - size.left, size.bottom = parentHeight - size.height - size.top, size.direction = computedStyle.direction, size.point = measurePoint(element);
    }
    return null;
  }
  /**
   * Required with getSnapshotBeforeUpdate to stop React complaining.
   */
  componentDidUpdate() {
  }
  render() {
    return this.props.children;
  }
};
function PopChild({ children, isPresent, anchorX, anchorY, root: root2, pop, popNode }) {
  let id3 = useId(), ref = useRef2(null), size = useRef2({
    width: 0,
    height: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    direction: "ltr"
  }), { nonce } = useContext(MotionConfigContext), childRef = pop !== !1 ? children.props?.ref ?? children?.ref : void 0, composedRef = useComposedRefs(ref, childRef), getElement = () => ref.current || popNode?.current?.current, insertPopRule = (sheet) => {
    let { width, height, top, left, right, bottom, direction } = size.current, isRTL = direction === "rtl", x = anchorX === "left" ? isRTL ? `right:${right}` : `left:${left}` : isRTL ? `left:${left}` : `right:${right}`, y = anchorY === "bottom" ? `bottom:${bottom}` : `top:${top}`;
    sheet?.insertRule(`[data-motion-pop-id="${id3}"]{position:absolute!important;width:${width}px!important;height:${height}px!important;${x}px!important;${y}px!important}`);
  };
  return useInsertionEffect(() => {
    let { width, height } = size.current, element = getElement();
    if (isPresent || !element)
      return;
    let wasInert = element.hasAttribute("inert"), restoreInert = () => {
      wasInert || element.removeAttribute("inert");
    };
    if (element.setAttribute("inert", ""), pop === !1 || !width || !height)
      return restoreInert;
    element.dataset.motionPopId = id3;
    let doc = element.ownerDocument, style = doc.createElement("style");
    nonce && (style.nonce = nonce);
    let parent = root2 ?? doc.head;
    parent.appendChild(style), insertPopRule(style.sheet);
    let dx = 0, dy = 0;
    return microtask.setup(() => {
      let [x, y] = measurePoint(element);
      dx = size.current.point[0] - x, dy = size.current.point[1] - y;
    }), microtask.read(() => {
      let { sheet } = style;
      if (!sheet || !dx && !dy)
        return;
      let s = size.current;
      s.left += dx, s.right -= dx, s.top += dy, s.bottom -= dy, sheet.deleteRule(0), insertPopRule(sheet);
    }), () => {
      restoreInert(), element.removeAttribute("data-motion-pop-id"), parent.contains(style) && parent.removeChild(style);
    };
  }, [isPresent]), jsx(PopChildMeasure, { isPresent, getElement, sizeRef: size, pop, children: pop === !1 ? children : React2.cloneElement(children, { ref: composedRef }) });
}

// node_modules/framer-motion/dist/es/components/AnimatePresence/PresenceChild.mjs
var PresenceChild = ({ children, initial, isPresent, onExitComplete, custom, presenceAffectsLayout, mode, anchorX, anchorY, root: root2 }) => {
  loadExitFeature();
  let presenceChildren = useConstant(newChildrenMap), id3 = useId2(), popNode = useRef3(), isPresentRef = useRef3(isPresent), onExitCompleteRef = useRef3(onExitComplete);
  useIsomorphicLayoutEffect(() => {
    isPresentRef.current = isPresent, onExitCompleteRef.current = onExitComplete;
  });
  let isReusedContext = !0, context = useMemo(() => (isReusedContext = !1, {
    id: id3,
    initial,
    isPresent,
    custom,
    onExitComplete: (childId) => {
      presenceChildren.set(childId, !0);
      for (let isComplete of presenceChildren.values())
        if (!isComplete)
          return;
      onExitComplete && onExitComplete();
    },
    register: (childId, node) => (presenceChildren.set(childId, !1), node && node.parent?.presenceContext?.id !== id3 && (popNode.current = node), () => {
      presenceChildren.delete(childId), !isPresentRef.current && !presenceChildren.size && onExitCompleteRef.current?.();
    })
  }), [isPresent, presenceChildren, onExitComplete]);
  return presenceAffectsLayout && isReusedContext && (context = { ...context }), useMemo(() => {
    presenceChildren.forEach((_, key) => presenceChildren.set(key, !1));
  }, [isPresent]), React3.useEffect(() => {
    !isPresent && !presenceChildren.size && onExitComplete && onExitComplete();
  }, [isPresent]), children = jsx2(PopChild, { pop: mode === "popLayout", isPresent, anchorX, anchorY, root: root2, popNode, children }), jsx2(PresenceContext.Provider, { value: context, children });
};
function newChildrenMap() {
  return /* @__PURE__ */ new Map();
}

// node_modules/framer-motion/dist/es/components/AnimatePresence/index.mjs
init_use_presence();

// node_modules/framer-motion/dist/es/components/AnimatePresence/utils.mjs
import { Children, isValidElement } from "react";
var getChildKey = (child) => child.key || "";
function onlyElements(children) {
  let filtered = [];
  return Children.forEach(children, (child) => {
    isValidElement(child) && filtered.push(child);
  }), filtered;
}

// node_modules/framer-motion/dist/es/components/AnimatePresence/index.mjs
var AnimatePresence = ({ children, custom, initial = !0, onExitComplete, presenceAffectsLayout = !0, mode = "sync", propagate = !1, anchorX = "left", anchorY = "top", root: root2 }) => {
  let [isParentPresent, safeToRemove] = usePresence(propagate), presentChildren = useMemo2(() => onlyElements(children), [children]), presentKeys = propagate && !isParentPresent ? [] : presentChildren.map(getChildKey), isInitialRender = useRef4(!0), exitComplete = useConstant(() => /* @__PURE__ */ new Map()), exitingComponents = useRef4(/* @__PURE__ */ new Set()), [diffedChildren, setDiffedChildren] = useState(presentChildren), [renderedChildren, setRenderedChildren] = useState(presentChildren);
  useIsomorphicLayoutEffect(() => {
    propagate && !isParentPresent && !renderedChildren.length && safeToRemove?.();
  }, [isParentPresent, propagate, renderedChildren.length, safeToRemove]);
  let pendingExitComplete = useRef4();
  useEffect4(() => () => {
    let callback = pendingExitComplete.current;
    pendingExitComplete.current = void 0, callback?.();
  }, [renderedChildren]), useIsomorphicLayoutEffect(() => {
    isInitialRender.current = !1;
    for (let i = 0; i < renderedChildren.length; i++) {
      let key = getChildKey(renderedChildren[i]);
      presentKeys.includes(key) ? (exitComplete.delete(key), exitingComponents.current.delete(key)) : exitComplete.get(key) !== !0 && exitComplete.set(key, !1);
    }
  }, [renderedChildren, presentKeys.length, presentKeys.join("-")]);
  let exitingChildren = [];
  if (presentChildren !== diffedChildren) {
    let nextChildren = [...presentChildren], insertionIndex = 0;
    for (let child of renderedChildren) {
      let presentIndex = presentKeys.indexOf(getChildKey(child));
      presentIndex === -1 ? (nextChildren.splice(insertionIndex++, 0, child), exitingChildren.push(child)) : insertionIndex = presentIndex + exitingChildren.length + 1;
    }
    return exitingChildren.every((child) => exitComplete.get(getChildKey(child))) ? nextChildren = presentChildren : mode === "wait" && (nextChildren = exitingChildren), setRenderedChildren(onlyElements(nextChildren)), setDiffedChildren(presentChildren), null;
  }
  let { forceRender } = useContext3(LayoutGroupContext);
  return jsx3(Fragment, { children: renderedChildren.map((child) => {
    let key = getChildKey(child), isPresent = propagate && !isParentPresent ? !1 : presentChildren === renderedChildren || presentKeys.includes(key), onExit = () => {
      if (exitingComponents.current.has(key))
        return;
      if (exitComplete.has(key))
        exitingComponents.current.add(key), exitComplete.set(key, !0);
      else
        return;
      let isEveryExitComplete = !0;
      exitComplete.forEach((isExitComplete) => {
        isExitComplete || (isEveryExitComplete = !1);
      }), isEveryExitComplete && (forceRender?.(), setDiffedChildren([]), propagate && safeToRemove?.(), pendingExitComplete.current = onExitComplete);
    };
    return jsx3(PresenceChild, { isPresent, initial: !isInitialRender.current || initial ? void 0 : !1, custom, presenceAffectsLayout, mode, root: root2, onExitComplete: isPresent ? void 0 : onExit, anchorX, anchorY, children: child }, key);
  }) });
};

// node_modules/framer-motion/dist/es/context/LazyContext.mjs
import { createContext as createContext4 } from "react";
var LazyContext = /* @__PURE__ */ createContext4({
  strict: !1
});

// node_modules/framer-motion/dist/es/components/MotionConfig/index.mjs
init_es2();
import { jsx as jsx4 } from "react/jsx-runtime";
import { useContext as useContext4, useMemo as useMemo3 } from "react";
function MotionConfig({ children, ...config }) {
  let parentConfig = useContext4(MotionConfigContext);
  config = { ...parentConfig, ...config }, config.transition = resolveTransition(config.transition, parentConfig.transition), config.isStatic = useConstant(() => config.isStatic);
  let context = useMemo3(() => config, [
    JSON.stringify(config.transition),
    config.transformPagePoint,
    config.reducedMotion,
    config.skipAnimations,
    config.isValidProp
  ]);
  return jsx4(MotionConfigContext.Provider, { value: context, children });
}

// node_modules/framer-motion/dist/es/motion/index.mjs
init_es2();
import { jsxs, jsx as jsx5 } from "react/jsx-runtime";
init_LayoutGroupContext();
import { forwardRef, memo as memo2, useContext as useContext8, useRef as useRef7, useReducer, useEffect as useEffect6 } from "react";

// node_modules/framer-motion/dist/es/context/MotionContext/index.mjs
import { createContext as createContext5 } from "react";
var MotionContext = /* @__PURE__ */ createContext5({});

// node_modules/framer-motion/dist/es/context/MotionContext/create.mjs
import { useContext as useContext5, useMemo as useMemo4 } from "react";

// node_modules/framer-motion/dist/es/context/MotionContext/utils.mjs
init_es2();
function getCurrentTreeVariants(props, context) {
  if (isControllingVariants(props)) {
    let { initial, animate } = props;
    return {
      initial: initial === !1 || isVariantLabel(initial) ? initial : void 0,
      animate: isVariantLabel(animate) ? animate : void 0
    };
  }
  return props.inherit !== !1 ? context : {};
}

// node_modules/framer-motion/dist/es/context/MotionContext/create.mjs
function useCreateMotionContext(props) {
  let { initial, animate } = getCurrentTreeVariants(props, useContext5(MotionContext));
  return useMemo4(() => ({ initial, animate }), [variantLabelsAsDependency(initial), variantLabelsAsDependency(animate)]);
}
function variantLabelsAsDependency(prop) {
  return Array.isArray(prop) ? prop.join(" ") : prop;
}

// node_modules/framer-motion/dist/es/render/dom/use-render.mjs
init_es2();
import { useMemo as useMemo7, createElement, Fragment as Fragment2 } from "react";

// node_modules/framer-motion/dist/es/render/html/use-props.mjs
init_es2();
import { useMemo as useMemo5 } from "react";
function copyRawValuesOnly(target, source, props) {
  for (let key in source)
    !isMotionValue(source[key]) && !isForcedMotionValue(key, props) && (target[key] = source[key]);
}
function useInitialMotionValues(props, visualState) {
  return useMemo5(() => ({ ...buildVisualProps(getStyleRender, visualState, props).style }), [visualState]);
}
function useStyle(props, visualState) {
  let styleProp = props.style || {}, style = {};
  return copyRawValuesOnly(style, styleProp, props), Object.assign(style, useInitialMotionValues(props, visualState)), style;
}
function useHTMLProps(props, visualState) {
  let htmlProps = {}, style = useStyle(props, visualState);
  return props.drag && props.dragListener !== !1 && (htmlProps.draggable = !1, style.userSelect = style.WebkitUserSelect = style.WebkitTouchCallout = "none", style.touchAction = props.drag === !0 ? "none" : `pan-${props.drag === "x" ? "y" : "x"}`), props.tabIndex === void 0 && (props.onTap || props.onTapStart || props.whileTap) && (htmlProps.tabIndex = 0), htmlProps.style = style, htmlProps;
}

// node_modules/framer-motion/dist/es/render/svg/use-props.mjs
init_es2();
import { useMemo as useMemo6 } from "react";
function useSVGProps(props, visualState, _isStatic, Component4) {
  let visualProps = useMemo6(() => {
    let { attrs, style } = buildVisualProps(getSVGRender, visualState, props, Component4);
    return { ...attrs, style: { ...style } };
  }, [visualState]);
  if (props.style) {
    let style = {};
    return copyRawValuesOnly(style, props.style, props), { ...visualProps, style: { ...style, ...visualProps.style } };
  }
  return visualProps;
}

// node_modules/framer-motion/dist/es/render/dom/utils/filter-props.mjs
init_es2();

// node_modules/framer-motion/dist/es/motion/utils/valid-prop.mjs
var validMotionProps = /* @__PURE__ */ new Set([
  "animate",
  "exit",
  "variants",
  "initial",
  "style",
  "values",
  "transition",
  "transformTemplate",
  "custom",
  "inherit",
  "onBeforeLayoutMeasure",
  "onAnimationStart",
  "onAnimationComplete",
  "onUpdate",
  "onDragStart",
  "onDrag",
  "onDragEnd",
  "onMeasureDragConstraints",
  "onDirectionLock",
  "onDragTransitionEnd",
  "_dragX",
  "_dragY",
  "onHoverStart",
  "onHoverEnd",
  "onViewportEnter",
  "onViewportLeave",
  "globalTapTarget",
  "tap",
  "propagate",
  "ignoreStrict",
  "viewport",
  "pinch"
]);
function isValidMotionProp(key) {
  return key.startsWith("while") || key.startsWith("drag") && key !== "draggable" || key.startsWith("layout") || key.startsWith("onTap") || key.startsWith("onPan") || key.startsWith("onLayout") || validMotionProps.has(key);
}

// node_modules/framer-motion/dist/es/render/dom/utils/filter-props.mjs
function shouldForward(key, isValidProp) {
  return key.startsWith("on") ? !isValidMotionProp(key) : isValidProp?.(key) ?? !isValidMotionProp(key);
}
function filterProps(props, isDom, forwardMotionProps, isValidProp) {
  let filteredProps = {};
  for (let key in props)
    if (!(key === "values" && typeof props.values == "object") && !isMotionValue(props[key])) {
      if (key === "fx") {
        props.fx && (filteredProps.fx = "");
        continue;
      }
      (shouldForward(key, isValidProp) || forwardMotionProps === !0 && isValidMotionProp(key) || !isDom && !isValidMotionProp(key) || // If trying to use native HTML drag events, forward drag listeners
      props.draggable && key.startsWith("onDrag")) && (filteredProps[key] = props[key]);
    }
  return filteredProps;
}

// node_modules/framer-motion/dist/es/render/svg/lowercase-elements.mjs
var lowercaseSVGElements = [
  "animate",
  "circle",
  "defs",
  "desc",
  "ellipse",
  "g",
  "image",
  "line",
  "filter",
  "marker",
  "mask",
  "metadata",
  "path",
  "pattern",
  "polygon",
  "polyline",
  "rect",
  "stop",
  "switch",
  "symbol",
  "svg",
  "text",
  "tspan",
  "use",
  "view"
];

// node_modules/framer-motion/dist/es/render/dom/utils/is-svg-component.mjs
function isSVGComponent(Component4) {
  return (
    /**
     * If it's not a string, it's a custom React component. Currently we only support
     * HTML custom React components.
     */
    typeof Component4 != "string" || /**
     * If it contains a dash, the element is a custom HTML webcomponent.
     */
    Component4.includes("-") ? !1 : (
      /**
       * If it's in our list of lowercase SVG tags, it's an SVG component
       */
      !!(lowercaseSVGElements.indexOf(Component4) > -1 || /**
       * If it contains a capital letter, it's an SVG component
       */
      /[A-Z]/u.test(Component4))
    )
  );
}

// node_modules/framer-motion/dist/es/render/dom/use-render.mjs
function useRender(Component4, props, ref, { latestValues }, isStatic, forwardMotionProps = !1, isSVG, isValidProp) {
  let visualProps = (isSVG ?? isSVGComponent(Component4) ? useSVGProps : useHTMLProps)(props, latestValues, isStatic, Component4), filteredProps = filterProps(props, typeof Component4 == "string", forwardMotionProps, isValidProp), { children } = props, renderedChildren = useMemo7(() => isMotionValue(children) ? children.get() : children, [children]);
  return createElement(Component4, Component4 !== Fragment2 ? {
    ...filteredProps,
    ...visualProps,
    ref,
    children: renderedChildren
  } : { children: renderedChildren });
}

// node_modules/framer-motion/dist/es/render/html/use-html-visual-state.mjs
init_es2();

// node_modules/framer-motion/dist/es/motion/utils/use-visual-state.mjs
init_es2();
import { useContext as useContext6 } from "react";
init_PresenceContext();
function makeState({ scrapeMotionValuesFromProps: scrapeMotionValuesFromProps3 }, props, context, presenceContext) {
  let motionValues = {};
  return {
    latestValues: makeLatestValues(props, context, presenceContext, scrapeMotionValuesFromProps3, motionValues),
    motionValues
  };
}
function makeLatestValues(props, context, presenceContext, scrapeMotionValues, rendered) {
  let values = {}, motionValues = scrapeMotionValues(props, {});
  for (let key in motionValues)
    values[key] = rendered[key] = resolveMotionValue(motionValues[key]);
  let { initial, animate } = props, isControllingVariants$1 = isControllingVariants(props), isVariantNode$1 = isVariantNode(props);
  context && isVariantNode$1 && !isControllingVariants$1 && props.inherit !== !1 && (initial === void 0 && (initial = context.initial), animate === void 0 && (animate = context.animate));
  let isInitialAnimationBlocked = presenceContext ? presenceContext.initial === !1 : !1;
  isInitialAnimationBlocked = isInitialAnimationBlocked || initial === !1;
  let variantToSet = isInitialAnimationBlocked ? animate : initial;
  if (variantToSet && typeof variantToSet != "boolean" && !isAnimationControls(variantToSet)) {
    let list = Array.isArray(variantToSet) ? variantToSet : [variantToSet];
    for (let i = 0; i < list.length; i++) {
      let resolved = resolveVariantFromProps(props, list[i]);
      if (resolved) {
        let { transitionEnd, transition, ...target } = resolved;
        for (let key in target) {
          let valueTarget = target[key];
          if (Array.isArray(valueTarget)) {
            let index = isInitialAnimationBlocked ? valueTarget.length - 1 : 0;
            valueTarget = valueTarget[index];
          }
          valueTarget !== null && (values[key] = key === "opacity" && valueTarget === 0 && !isInitialAnimationBlocked && !motionValues.opacity ? 1e-3 : valueTarget);
        }
        for (let key in transitionEnd)
          values[key] = transitionEnd[key];
      }
    }
  }
  return values;
}
var makeUseVisualState = (config) => (props, isStatic) => {
  let context = useContext6(MotionContext), presenceContext = useContext6(PresenceContext), make = () => makeState(config, props, context, presenceContext);
  return isStatic ? make() : useConstant(make);
};

// node_modules/framer-motion/dist/es/render/html/use-html-visual-state.mjs
var useHTMLVisualState = /* @__PURE__ */ makeUseVisualState({
  scrapeMotionValuesFromProps
});

// node_modules/framer-motion/dist/es/render/svg/use-svg-visual-state.mjs
init_es2();
var useSVGVisualState = /* @__PURE__ */ makeUseVisualState({
  scrapeMotionValuesFromProps: scrapeMotionValuesFromProps2
});

// node_modules/framer-motion/dist/es/utils/is-shallow-equal.mjs
function isShallowEqual(a, b, isEqual = (x, y) => x === y) {
  if (a === b)
    return !0;
  let type = a?.constructor;
  if (!b || type !== b.constructor || type !== Object && type !== Array)
    return !1;
  let numKeys = 0;
  for (let key in b)
    if (numKeys++, !isEqual(a[key], b[key]))
      return !1;
  for (let _ in a)
    numKeys--;
  return !numKeys;
}

// node_modules/framer-motion/dist/es/motion/utils/symbol.mjs
var motionComponentSymbol = /* @__PURE__ */ Symbol.for("motionComponentSymbol");

// node_modules/framer-motion/dist/es/motion/utils/use-motion-ref.mjs
import { useRef as useRef5, useInsertionEffect as useInsertionEffect2, useCallback as useCallback3 } from "react";
function useMotionRef(visualState, visualElement, externalRef) {
  let externalRefContainer = useRef5(externalRef);
  useInsertionEffect2(() => {
    externalRefContainer.current = externalRef;
  });
  let refCleanup = useRef5(null);
  return useCallback3((instance) => {
    instance && visualState.onMount?.(instance), visualElement && (instance ? visualElement.mount(instance) : visualElement.unmount());
    let ref = externalRefContainer.current;
    if (typeof ref == "function")
      if (instance) {
        let cleanup = ref(instance);
        typeof cleanup == "function" && (refCleanup.current = cleanup);
      } else refCleanup.current ? (refCleanup.current(), refCleanup.current = null) : ref(instance);
    else ref && (ref.current = instance);
  }, [visualElement]);
}

// node_modules/framer-motion/dist/es/motion/utils/use-visual-element.mjs
init_es2();
import { useContext as useContext7, useRef as useRef6, useInsertionEffect as useInsertionEffect3, useEffect as useEffect5 } from "react";
init_PresenceContext();
init_SwitchLayoutGroupContext();
function useVisualElement(Component4, visualState, props, createVisualElement, ProjectionNodeConstructor, isSVG) {
  let { visualElement: parent, project: project2 } = useContext7(MotionContext), lazyContext = useContext7(LazyContext), presenceContext = useContext7(PresenceContext), motionConfig = useContext7(MotionConfigContext), reducedMotionConfig = motionConfig.reducedMotion, skipAnimations = motionConfig.skipAnimations, visualElementRef = useRef6(null), hasMountedOnce = useRef6(!1);
  createVisualElement = createVisualElement || lazyContext.renderer, !visualElementRef.current && createVisualElement && (visualElementRef.current = createVisualElement(Component4, {
    visualState,
    parent,
    props,
    presenceContext,
    blockInitialAnimation: presenceContext ? presenceContext.initial === !1 : !1,
    reducedMotionConfig,
    skipAnimations,
    isSVG
  }), hasMountedOnce.current && visualElementRef.current && (visualElementRef.current.manuallyAnimateOnMount = !0));
  let visualElement = visualElementRef.current, initialLayoutGroupConfig = useContext7(SwitchLayoutGroupContext);
  visualElement && ProjectionNodeConstructor && (visualElement.type === "html" || visualElement.type === "svg") && (project2?.(), ProjectionNodeConstructor.create(visualElement, props, initialLayoutGroupConfig)), useInsertionEffect3(() => {
    visualElement && visualElement.props !== props && visualElement.update(props, presenceContext);
  });
  let optimisedAppearId = props[optimizedAppearDataAttribute], wantsHandoff = useRef6(!!optimisedAppearId && typeof window < "u" && !window.MotionHandoffIsComplete?.(optimisedAppearId) && window.MotionHasOptimisedAnimation?.(optimisedAppearId));
  return useIsomorphicLayoutEffect(() => {
    !hasMountedOnce.current || !visualElement || (visualElement.animationState?.animateChanges(), visualElement.enteringChildren = void 0);
  }, []), useIsomorphicLayoutEffect(() => {
    hasMountedOnce.current = !0, visualElement && (window.MotionIsMounted = !0, visualElement.updateFeatures(), visualElement.scheduleRenderMicrotask(), wantsHandoff.current && visualElement.animationState?.animateChanges());
  }), useEffect5(() => {
    visualElement && (wantsHandoff.current || visualElement.animationState?.animateChanges(), wantsHandoff.current && (queueMicrotask(() => {
      window.MotionHandoffMarkAsComplete?.(optimisedAppearId);
    }), wantsHandoff.current = !1), visualElement.enteringChildren = void 0);
  }), visualElement;
}

// node_modules/framer-motion/dist/es/motion/index.mjs
function createMotionComponent(Component4, { forwardMotionProps = !1, type } = {}, preloadedFeatures, createVisualElement, useFeatures) {
  preloadedFeatures && loadFeatures(preloadedFeatures);
  let isSVG = type ? type === "svg" : isSVGComponent(Component4), useVisualState = isSVG ? useSVGVisualState : useHTMLVisualState;
  function MotionDOMComponent(props, externalRef) {
    let MeasureLayout2, layoutId = useLayoutId(props);
    useConstant(() => !!rootProjectionNode.current?.sharedNodes.get(layoutId)?.lead && props.initial) && (props = { ...props, initial: !1 });
    let configAndProps = {
      ...useContext8(MotionConfigContext),
      ...props,
      layoutId
    }, { isStatic, isValidProp } = configAndProps, context = useCreateMotionContext(props), visualState = useVisualState(props, isStatic);
    if (isStatic && useRenderOnChange(props), !isStatic && typeof window < "u") {
      let FetchedMeasureLayout = useFeatures?.(configAndProps, context), measure = useRef7(void 0), layoutProjection = getProjectionFunctionality(configAndProps);
      context.visualElement = useVisualElement(Component4, visualState, configAndProps, createVisualElement, layoutProjection.ProjectionNode, isSVG), (layoutProjection.isEnabled || context.visualElement?.projection?.options.layoutId) && (MeasureLayout2 = measure.current || (measure.current = FetchedMeasureLayout || layoutProjection.MeasureLayout));
    }
    return jsxs(MotionContext.Provider, { value: context, children: [MeasureLayout2 && context.visualElement ? jsx5(MeasureLayout2, { visualElement: context.visualElement, ...configAndProps }) : null, useRender(Component4, props, useMotionRef(visualState, context.visualElement, externalRef), visualState, isStatic, forwardMotionProps, isSVG, isValidProp)] });
  }
  MotionDOMComponent.displayName = `motion.${typeof Component4 == "string" ? Component4 : `create(${Component4.displayName ?? Component4.name ?? ""})`}`;
  let ForwardRefMotionComponent = forwardRef(MotionDOMComponent), MemoMotionComponent = typeof Component4 == "string" ? memo2(ForwardRefMotionComponent, arePropsEqual) : ForwardRefMotionComponent;
  return MemoMotionComponent[motionComponentSymbol] = Component4, MemoMotionComponent;
}
function useRenderOnChange(props) {
  let [, render] = useReducer((n) => n + 1, 0);
  useEffect6(() => {
    let stops = [], onChange = () => queueMicrotask(render), subscribe = (values = {}) => {
      for (let key in values) {
        let value = values[key];
        isMotionValue(value) && stops.push(value.on("change", onChange));
      }
    };
    return subscribe(props), subscribe(props.style), () => stops.forEach((stop) => stop());
  });
}
var arePropsEqual = (prev, next) => !next.layout && next.layoutId === void 0 && !next.drag && isShallowEqual(prev, next, isShallowEqual);
function useLayoutId({ layoutId }) {
  let layoutGroupId = useContext8(LayoutGroupContext).id;
  return layoutGroupId && layoutId !== void 0 ? layoutGroupId + "-" + layoutId : layoutId;
}
function getProjectionFunctionality(props) {
  let { drag: drag2, layout: layout2 } = getInitializedFeatureDefinitions();
  return {
    ...drag2,
    ...layout2,
    isEnabled: drag2?.isEnabled(props) || layout2?.isEnabled(props)
  };
}

// node_modules/framer-motion/dist/es/render/components/create-proxy.mjs
function createMotionProxy(preloadedFeatures, createVisualElement, useFeatures) {
  if (typeof Proxy > "u")
    return createMotionComponent;
  let componentCache = /* @__PURE__ */ new Map(), factory = (Component4, options) => createMotionComponent(Component4, options, preloadedFeatures, createVisualElement, useFeatures), deprecatedFactoryFunction = factory;
  return new Proxy(deprecatedFactoryFunction, {
    /**
     * Called when `motion` is referenced with a prop: `motion.div`, `motion.input` etc.
     * The prop name is passed through as `key` and we can use that to generate a `motion`
     * DOM component with that name.
     */
    get: (_target, key) => key === "create" ? factory : (componentCache.has(key) || componentCache.set(key, factory(key)), componentCache.get(key))
  });
}

// node_modules/framer-motion/dist/es/render/dom/create-visual-element.mjs
init_es2();
import { Fragment as Fragment3 } from "react";
var createDomVisualElement = (Component4, options) => options.isSVG ?? isSVGComponent(Component4) ? new SVGVisualElement(options) : new HTMLVisualElement(options, {
  allowProjection: Component4 !== Fragment3
});

// node_modules/framer-motion/dist/es/motion/features/animation/index.mjs
init_es2();
var AnimationFeature = class extends Feature {
  /**
   * We dynamically generate the AnimationState manager as it contains a reference
   * to the underlying animation library. We only want to load that if we load this,
   * so people can optionally code split it out using the `m` component.
   */
  constructor(node) {
    super(node), node.animationState || (node.animationState = createAnimationState(node));
  }
  updateAnimationControlsSubscription() {
    let { animate } = this.node.getProps();
    isAnimationControls(animate) && (this.unmountControls = animate.subscribe(this.node));
  }
  /**
   * Subscribe any provided AnimationControls to the component's VisualElement
   */
  mount() {
    this.updateAnimationControlsSubscription();
  }
  update() {
    this.node.getProps().animate !== this.node.prevProps?.animate && this.updateAnimationControlsSubscription();
  }
  unmount() {
    this.node.animationState.reset(), this.unmountControls?.();
  }
};

// node_modules/framer-motion/dist/es/gestures/hover.mjs
init_es2();
function handleGestureEvent(node, event, gesture, lifecycle, isRepeat) {
  let { props } = node, whileKey = "while" + gesture;
  !isRepeat && node.animationState && props[whileKey] && node.animationState.setActive(whileKey, lifecycle === "Start");
  let callback = props["on" + gesture + lifecycle];
  callback && frame.postRender(() => callback(event, extractEventInfo(event)));
}
var HoverGesture = class extends Feature {
  mount() {
    let { current } = this.node;
    current && (this.unmount = hover(current, (_element, startEvent) => (handleGestureEvent(this.node, startEvent, "Hover", "Start"), (endEvent) => handleGestureEvent(this.node, endEvent, "Hover", "End"))));
  }
  unmount() {
  }
};

// node_modules/framer-motion/dist/es/gestures/focus.mjs
init_es2();
init_es();
var FocusGesture = class extends Feature {
  onFocus() {
    let isFocusVisible = !1;
    try {
      isFocusVisible = this.node.current.matches(":focus-visible");
    } catch {
      isFocusVisible = !0;
    }
    !isFocusVisible || !this.node.animationState || (this.node.animationState.setActive("whileFocus", !0), this.isActive = !0);
  }
  onBlur() {
    !this.isActive || !this.node.animationState || (this.node.animationState.setActive("whileFocus", !1), this.isActive = !1);
  }
  mount() {
    this.unmount = pipe(addDomEvent(this.node.current, "focus", () => this.onFocus()), addDomEvent(this.node.current, "blur", () => this.onBlur()));
  }
  unmount() {
  }
};

// node_modules/framer-motion/dist/es/gestures/press.mjs
init_es2();
function handlePressEvent(node, event, lifecycle, isRepeat) {
  node.current instanceof HTMLButtonElement && node.current.disabled || handleGestureEvent(node, event, "Tap", lifecycle, isRepeat);
}
var PressGesture = class extends Feature {
  constructor() {
    super(...arguments), this.options = {};
  }
  mount() {
    let { current } = this.node;
    current && (this.update(), this.unmount = press(current, (_element, startEvent) => (handlePressEvent(this.node, startEvent, "Start"), {
      onComplete: (endEvent, { success }) => handlePressEvent(this.node, endEvent, success ? "" : "Cancel"),
      onRepeat: () => handlePressEvent(this.node, startEvent, "", !0)
    }), this.options));
  }
  update() {
    let { options, node } = this, { globalTapTarget, propagate, tap } = node.props;
    for (let key in options)
      delete options[key];
    Object.assign(options, tap, {
      useGlobalTarget: globalTapTarget,
      stopPropagation: propagate?.tap === !1
    });
  }
  unmount() {
  }
};

// node_modules/framer-motion/dist/es/motion/features/viewport/index.mjs
init_es2();

// node_modules/framer-motion/dist/es/motion/features/viewport/observers.mjs
var observers = /* @__PURE__ */ new WeakMap();
function getObserver({ root: root2, ...options }) {
  let lookupRoot = root2 || document, rootObservers = observers.get(lookupRoot);
  rootObservers || observers.set(lookupRoot, rootObservers = {});
  let key = JSON.stringify(options);
  if (!rootObservers[key]) {
    let handlers = /* @__PURE__ */ new WeakMap();
    rootObservers[key] = {
      handlers,
      observer: new IntersectionObserver((entries2) => {
        for (let i = 0; i < entries2.length; i++) {
          let entry = entries2[i], handler = handlers.get(entry.target);
          typeof handler == "function" ? handler(entry) : handler?.forEach((h) => h(entry));
        }
      }, { root: root2, ...options })
    };
  }
  return rootObservers[key];
}
function observe({ observer, handlers }, element, handler) {
  let current = handlers.get(element);
  current ? (observer.unobserve(element), typeof current == "function" ? handlers.set(element, /* @__PURE__ */ new Set([current, handler])) : current.add(handler)) : handlers.set(element, handler), observer.observe(element);
}
function unobserve({ observer, handlers }, element, handler) {
  let current = handlers.get(element);
  if (current) {
    if (typeof current == "function") {
      if (current !== handler)
        return;
    } else if (!current.delete(handler) || current.size)
      return;
    handlers.delete(element), observer.unobserve(element);
  }
}
function observeIntersection(element, options, handler) {
  let shared = getObserver(options);
  return observe(shared, element, handler), () => unobserve(shared, element, handler);
}

// node_modules/framer-motion/dist/es/motion/features/viewport/index.mjs
var thresholdNames = {
  some: 0,
  all: 1
}, InViewFeature = class extends Feature {
  startObserver() {
    this.stopObserver?.();
    let { viewport = {} } = this.node.getProps(), { root: root2, margin: rootMargin, amount = "some", once } = viewport;
    if (once && this.hasEnteredView)
      return;
    let options = {
      root: root2 ? root2.current : void 0,
      rootMargin,
      threshold: typeof amount == "number" ? amount : thresholdNames[amount]
    }, onIntersectionUpdate = (entry) => {
      let { isIntersecting } = entry;
      if (!this.isInView == !isIntersecting || (this.isInView = isIntersecting, once && !isIntersecting && this.hasEnteredView))
        return;
      isIntersecting && (this.hasEnteredView = !0, once && this.stopObserver?.()), this.node.animationState?.setActive("whileInView", isIntersecting);
      let { onViewportEnter, onViewportLeave } = this.node.getProps();
      (isIntersecting ? onViewportEnter : onViewportLeave)?.(entry);
    };
    this.stopObserver = observeIntersection(this.node.current, options, onIntersectionUpdate);
  }
  mount() {
    this.startObserver();
  }
  update() {
    if (typeof IntersectionObserver > "u")
      return;
    let { props, prevProps } = this.node;
    ["amount", "margin", "root"].some(hasViewportOptionChanged(props, prevProps)) && this.startObserver();
  }
  unmount() {
    this.stopObserver?.(), this.hasEnteredView = !1, this.isInView = !1;
  }
};
function hasViewportOptionChanged({ viewport = {} }, { viewport: prevViewport = {} } = {}) {
  return (name) => viewport[name] !== prevViewport[name];
}

// node_modules/framer-motion/dist/es/motion/features/gestures.mjs
var gestureAnimations = {
  inView: {
    Feature: InViewFeature
  },
  tap: {
    Feature: PressGesture
  },
  focus: {
    Feature: FocusGesture
  },
  hover: {
    Feature: HoverGesture
  }
};

// node_modules/framer-motion/dist/es/index.mjs
init_es2();

// node_modules/framer-motion/dist/es/value/use-combine-values.mjs
init_es2();

// node_modules/framer-motion/dist/es/value/use-motion-value.mjs
init_es2();
import { useContext as useContext10, useState as useState2, useEffect as useEffect7 } from "react";
function useMotionValue(initial) {
  let value = useConstant(() => motionValue(initial)), { isStatic } = useContext10(MotionConfigContext);
  if (isStatic) {
    let [, setLatest] = useState2(initial);
    useEffect7(() => value.on("change", setLatest), []);
  }
  return value;
}

// node_modules/framer-motion/dist/es/value/use-combine-values.mjs
function useCombineMotionValues(values, combineValues) {
  let value = useMotionValue(combineValues()), updateValue = () => value.set(combineValues());
  return updateValue(), useIsomorphicLayoutEffect(() => {
    let scheduleUpdate = () => frame.preRender(updateValue, !1, !0), subscriptions = values.map((v) => v.on("change", scheduleUpdate));
    return updateValue(), () => {
      subscriptions.forEach((unsubscribe) => unsubscribe()), cancelFrame(updateValue);
    };
  }), value;
}

// node_modules/framer-motion/dist/es/value/use-follow-value.mjs
init_es2();
import { useContext as useContext11, useInsertionEffect as useInsertionEffect4 } from "react";

// node_modules/framer-motion/dist/es/value/use-computed.mjs
init_es2();
function useComputed(compute) {
  collectMotionValues.current = [], compute();
  let value = useCombineMotionValues(collectMotionValues.current, compute);
  return collectMotionValues.current = void 0, value;
}

// node_modules/framer-motion/dist/es/value/use-follow-value.mjs
function useFollow(source, options, attach) {
  let { isStatic } = useContext11(MotionConfigContext), getFromSource = () => isMotionValue(source) ? source.get() : source;
  if (isStatic)
    return useComputed(getFromSource);
  let value = useMotionValue(getFromSource());
  return useInsertionEffect4(() => attach(value, source, options), [value, JSON.stringify(options)]), value;
}

// node_modules/framer-motion/dist/es/value/use-spring.mjs
init_es2();
function useSpring(source, options = {}) {
  return useFollow(source, options, attachSpring);
}

// node_modules/framer-motion/dist/es/utils/reduced-motion/use-reduced-motion.mjs
init_es2();
import { useState as useState3 } from "react";
function useReducedMotion() {
  !hasReducedMotionListener.current && initPrefersReducedMotion();
  let [shouldReduceMotion] = useState3(prefersReducedMotion.current);
  return shouldReduceMotion;
}

// node_modules/framer-motion/dist/es/index.mjs
init_es();

// node_modules/framer-motion/dist/es/motion/features/layout/MeasureLayoutShell.mjs
init_es2();
init_use_presence();
init_LayoutGroupContext();
init_SwitchLayoutGroupContext();
import { jsx as jsx7 } from "react/jsx-runtime";
import { useContext as useContext12, Component as Component3 } from "react";
var measurers = /* @__PURE__ */ new WeakMap(), getLifecycle = () => getFeatureDefinitions().layout?.Lifecycle?.prototype, MeasureLayoutShell = class extends Component3 {
  componentDidMount() {
    measurers.set(this.props.visualElement, this), this.attach(), this.release();
  }
  attach() {
    getLifecycle()?.attach.call(this);
  }
  getSnapshotBeforeUpdate(prevProps) {
    return getLifecycle()?.getSnapshotBeforeUpdate.call(this, prevProps) || null;
  }
  componentDidUpdate() {
    getLifecycle()?.componentDidUpdate.call(this), this.release();
  }
  /**
   * Without a node there's no layout animation to hold an exit for. That's
   * so before the feature arrives, and for a component with only `drag`.
   * AnimatePresence notes which children are exiting after this commit,
   * so tell it once the commit is over.
   */
  release() {
    this.node || this.props.isPresent || queueMicrotask(() => this.safeToRemove());
  }
  /**
   * Forgotten, so a node made later isn't set up from the props of a
   * component that no longer has a layout to measure.
   */
  componentWillUnmount() {
    measurers.delete(this.props.visualElement), getLifecycle()?.componentWillUnmount.call(this);
  }
  safeToRemove() {
    this.props.safeToRemove?.();
  }
  render() {
    return null;
  }
};
function MeasureLayout(props) {
  let [isPresent, safeToRemove] = usePresence(), layoutGroup = useContext12(LayoutGroupContext);
  return jsx7(MeasureLayoutShell, { ...props, layoutGroup, switchLayoutGroup: useContext12(SwitchLayoutGroupContext), isPresent, safeToRemove });
}

// node_modules/framer-motion/dist/es/motion/features/use-async-features.mjs
init_es();
import { useContext as useContext13 } from "react";
init_SwitchLayoutGroupContext();
var entries = /* @__PURE__ */ new WeakMap(), mounted = /* @__PURE__ */ new Set();
function ensureNode(visualElement, ProjectionNode, made) {
  let { projection } = visualElement || {};
  if (!visualElement || projection && !projection.isMeasureOnly)
    return;
  ensureNode(visualElement.parent, ProjectionNode, made);
  let { current } = visualElement;
  visualElement.current = made ? null : current, ProjectionNode.create(visualElement, visualElement.props, entries.get(visualElement)?.promotion), visualElement.current = current, visualElement.projection !== projection && (made ? made.push(visualElement) : attachNode(visualElement));
}
var attachNode = (visualElement) => {
  visualElement.current && visualElement.projection.mount(visualElement.current), measurers.get(visualElement)?.attach();
}, project = (entry, made) => {
  let { visualElement } = entry.context, { layout: layout2, drag: drag2 } = getInitializedFeatureDefinitions(), ProjectionNode = layout2?.ProjectionNode || drag2?.ProjectionNode;
  visualElement && entries.set(visualElement, entry), ProjectionNode && ensureNode(visualElement, ProjectionNode, made);
}, notify = (keys) => {
  let definitions = getInitializedFeatureDefinitions(), made = [];
  for (let entry of mounted)
    project(entry, made);
  made.forEach(attachNode);
  for (let { context } of mounted) {
    let visualElement = context.visualElement;
    visualElement.current && keys.some((key) => definitions[key]?.isEnabled(visualElement.props)) && visualElement.updateFeatures();
  }
}, createEntry = () => {
  let entry = {
    mount: () => (mounted.add(entry), project(entry), () => mounted.delete(entry))
  };
  return entry;
}, retryDelay = 5e3, fetchFeature = (loaders, name) => {
  let loader = loaders[name];
  if (loader.promise)
    return loader.promise;
  let stopLoading = loader.whileLoading?.();
  return loader.promise = loader.load().then((features) => {
    loadFeatures(features), loader.isLoaded = !0;
  }, (error) => {
    throw loader.promise = void 0, loader.failedAt = Date.now(), warnOnce(!1, `${name} failed to load. A page reload may be needed: ${error}`), error;
  }), loader.promise.then(() => notify(loader.keys), noop).finally(stopLoading), loader.promise;
};
function useAsyncFeatures(props, context, loaders) {
  let entry = useConstant(createEntry), parent = useContext13(MotionContext);
  entry.promotion = useContext13(SwitchLayoutGroupContext), context.visualElement || (context.visualElement = entry.context?.visualElement), entry.context = context, context.project || (context.project = () => project(entry)), useIsomorphicLayoutEffect(entry.mount, []);
  let definitions = getInitializedFeatureDefinitions();
  for (let name in loaders) {
    let loader = loaders[name], definition = definitions[loader.keys[0]];
    if (definition.Feature || definition.ProjectionNode) {
      loader.isLoaded || (loader.isLoaded = !0, queueMicrotask(() => notify(loader.keys)));
      continue;
    }
    loader.promise || loader.failedAt > Date.now() - retryDelay || !loader.keys.some((key) => definitions[key]?.isEnabled(props)) || fetchFeature(loaders, name).catch(noop);
  }
  let ProjectionNode = definitions.layout?.ProjectionNode || definitions.drag?.ProjectionNode;
  return parent.project ? parent.project() : ProjectionNode && ensureNode(parent.visualElement, ProjectionNode), project(entry), MeasureLayout;
}

// node_modules/framer-motion/dist/es/render/components/motion-async/loaders.mjs
init_early_press();
var featureLoaders = {
  layout: {
    keys: ["layout"],
    load: () => Promise.resolve().then(() => (init_layout_fetched(), layout_fetched_exports)).then((m) => m.layout)
  },
  drag: {
    keys: ["drag", "pan"],
    /**
     * A press made before the code arrives starts a drag once it does.
     */
    whileLoading: watchEarlyPresses,
    load: () => Promise.resolve().then(() => (init_drag_measure(), drag_measure_exports)).then((m) => m.dragMeasure)
  }
};

// node_modules/framer-motion/dist/es/render/components/motion-async/proxy.mjs
var motion = /* @__PURE__ */ createMotionProxy(
  /* @__PURE__ */ Object.assign({ animation: { Feature: AnimationFeature }, layout: { MeasureLayout } }, gestureAnimations),
  createDomVisualElement,
  (props, context) => useAsyncFeatures(props, context, featureLoaders)
);
export {
  AnimatePresence,
  MotionConfig,
  motion,
  useReducedMotion,
  useSpring
};
