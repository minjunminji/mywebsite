'use client';

import { useEffect, useRef, type VideoHTMLAttributes } from 'react';

type Props = Omit<VideoHTMLAttributes<HTMLVideoElement>, 'autoPlay' | 'preload'> & {
  active: boolean;
  /** 0 to 1. */
  volume?: number;
};

/** CSS visibility alone doesn't stop media downloads or playback. */
export default function ProjectVideo({ active, volume = 1, ...props }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const update = () => {
      if (active && !document.hidden) void video.play().catch(() => {});
      else video.pause();
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      video.pause();
    };
  }, [active, props.src]);
  useEffect(() => {
    if (ref.current) ref.current.volume = volume;
  }, [volume]);
  return <video {...props} ref={ref} preload="none" />;
}
