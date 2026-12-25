// The computer keyboard as a piano. Keys go by their place (KeyboardEvent.code), so black and white keys line up on every layout.
export const PIANO_KEYS = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK'];
/** one octave down, one octave up */
export const OCTAVE_KEYS = ['KeyZ', 'KeyX'];

/** What is printed on a key that is called `letter` on an English keyboard; the letter itself when the layout is unknown. */
export const keyLabel = (letter: string, layout: { get(code: string): string | undefined } | null): string =>
  (layout?.get(`Key${letter}`) ?? letter).toUpperCase();
