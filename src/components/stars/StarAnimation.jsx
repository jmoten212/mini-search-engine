import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import gsap from "gsap";
import { createStarField } from "./starAnimation.js";
import "./stars.css";

// exposes start() and stop() -- start() ramps up to warp speed and holds until stop() slows the stars to a halt
const StarAnimation = forwardRef(function StarAnimation(_props, ref) {
  const canvasRef = useRef(null);
  const controlsRef = useRef(null);

  useEffect(() => {
    const field = createStarField(canvasRef.current);
    const state = { intensity: 0 };

    // draws every frame while the stars are moving, so they keep streaming while intensity holds at 1
    const tick = () => field.advance(state.intensity, gsap.ticker.deltaRatio(60) / 60);

    controlsRef.current = {
      start() {
        gsap.ticker.remove(tick);
        gsap.ticker.add(tick);
        gsap.to(state, { intensity: 1, duration: 2.5, ease: "power2.in", overwrite: true });
      },
      stop() {
        gsap.to(state, {
          intensity: 0,
          duration: 1.5,
          ease: "power2.out",
          overwrite: true,
          onComplete: () => gsap.ticker.remove(tick),
        });
      },
    };

    return () => {
      gsap.killTweensOf(state);
      gsap.ticker.remove(tick);
      field.destroy();
    };
  }, []);

  useImperativeHandle(ref, () => ({
    start: () => controlsRef.current?.start(),
    stop: () => controlsRef.current?.stop(),
  }));

  return <canvas ref={canvasRef} className="star-canvas" />;
});

export default StarAnimation;
