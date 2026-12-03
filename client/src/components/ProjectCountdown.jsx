import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import "./ProjectCountdown.css";
import { getCountdown } from "../utils/projectCountdown";

export default function ProjectCountdown({ deadline, className = "" }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const countdown = getCountdown(deadline, now);
  return <span className={`project-countdown project-countdown--${countdown.state} ${className}`.trim()}><Clock3 size={13} aria-hidden="true" /><span>{countdown.label}</span></span>;
}
