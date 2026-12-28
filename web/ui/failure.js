// What a browser says when nobody answers: Chrome, Firefox, Safari, and the library that asks the network.
const SILENCE = /failed to fetch|networkerror|load failed|network error|timed? ?out/i;

/** The arguments of t() for something that went wrong. key: the text for every other reason, with a {reason}. */
export const failure = (key, error) =>
  SILENCE.test(error.message) ? ["error.network"] : [key, { reason: error.message }];
