import { INK } from '@/theme';

type Props = {
  playing: boolean;
  /** Left out, it's just the outline. */
  fill?: string;
};

/** The play or pause mark in ink, for a 24×24 viewBox. */
export default function PlayPauseGlyph({ playing, fill = 'none' }: Props) {
  return (
    <g fill={fill} stroke={INK} strokeWidth="2" strokeLinejoin="round">
      {playing ? (
        <>
          <rect x="5.5" y="4" width="4.5" height="16" rx="1.2" />
          <rect x="14" y="4" width="4.5" height="16" rx="1.2" />
        </>
      ) : (
        <path d="M7 4v16l13-8z" />
      )}
    </g>
  );
}
