// What a browser says when nobody answers: Chrome, Firefox, Safari, and the library that asks the network. A server that is too busy counts as silent.
const SILENCE = /failed to fetch|networkerror|load failed|network error|timed? ?out|status code (?:429|503)/i;

// The library's words for an address where nothing is.
const NOTHING = /could not obtain contract instance/i;

// Where the visitor has written the address: only there it is an answer.
const ASKED = { "check.failed": "error.noContract", "check.failed.public": "error.noContract.public", "wallet.failed": "error.noContract" };

/** The arguments of t() for something that went wrong. key: the text for every other reason, with a {reason}. */
export const failure = (key, error) =>
  SILENCE.test(error.message) ? [key.endsWith(".public") ? "error.network.public" : "error.network"]
    : ASKED[key] && NOTHING.test(error.message) ? [ASKED[key]]
    : [key, { reason: error.message }];
