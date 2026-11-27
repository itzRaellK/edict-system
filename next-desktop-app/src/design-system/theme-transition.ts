export interface ThemeTransition { finished: Promise<void>; cancel(): void }

// Reveal the real new theme through a travelling ink edge; text and controls
// keep their positions because the transition uses browser snapshots.
export function paintTheme(commit: () => void): ThemeTransition {
  if (!document.startViewTransition) { commit(); return { finished: Promise.resolve(), cancel() {} }; }
  const width = innerWidth, height = innerHeight, margin = Math.max(80, width * .2);
  const wave = (front: number, bend: number, lean: number) => `path("M ${width + margin} ${-margin} L ${width + margin} ${height + margin} L ${front + lean} ${height + margin} C ${front + bend} ${height * .72} ${front - bend} ${height * .26} ${front - lean} ${-margin} Z")`;
  const transition = document.startViewTransition(commit);
  let animation: Animation | undefined;
  const painted = transition.ready.then(() => {
    animation = document.documentElement.animate([
      { clipPath: wave(width + margin, 0, 0), offset: 0 },
      { clipPath: wave(width * .83, width * .07, width * .1), offset: .2 },
      { clipPath: wave(width * .35, width * .1, width * .1), offset: .6 },
      { clipPath: wave(-margin, 0, 0), offset: 1 },
    ], { duration: 820, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'both', pseudoElement: '::view-transition-new(root)' });
    return animation.finished;
  }).catch(() => {});
  return {
    finished: Promise.all([painted, transition.finished.catch(() => {})]).then(() => { animation?.cancel(); }),
    cancel() { animation?.cancel(); transition.skipTransition(); },
  };
}
