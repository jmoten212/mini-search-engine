import { useEffect, useRef } from "react";
import { createNightSky } from "./starField.js";
import "./stars.css";

export default function NightSky() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const sky = createNightSky(canvasRef.current);
    return () => sky.destroy();
  }, []);

  return <canvas ref={canvasRef} className="star-canvas" />;
}