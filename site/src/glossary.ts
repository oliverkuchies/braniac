export interface GlossaryEntry {
  term: string;
  definition: string;
}

export const glossary: Record<string, GlossaryEntry> = {
  jitter: {
    term: 'jitter',
    definition:
      'A small random delay added to each retry so a burst of clients does not all retry at once.',
  },
  'exponential-backoff': {
    term: 'exponential backoff',
    definition:
      'Waiting longer between each retry (1s, 2s, 4s, and so on) to give a struggling service time to recover.',
  },
  generics: {
    term: 'generics',
    definition:
      'Writing one function or type and reusing it across many types without losing type safety.',
  },
  satisfies: {
    term: 'satisfies',
    definition:
      'The satisfies operator checks a value against a type while keeping its narrower, inferred type.',
  },
  await: {
    term: 'await',
    definition:
      'Pauses the function until a promise settles, then returns its value (or throws its error).',
  },
  'big-o': {
    term: 'Big-O',
    definition:
      'Notation for how much time or space an algorithm uses as the input size grows.',
  },
  'n-plus-1': {
    term: 'N+1',
    definition:
      'One query to load N rows, then one more query per row. A common performance trap.',
  },
};
