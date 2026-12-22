// Data shapes produced by tools/extract-rules.mjs and tools/build-data.mjs.

export interface RuleJson {
  re: string;
  flags: string;
  kind: 'tpl' | 'strip_errors' | 'strip_badpos';
  repl?: string; // for kind === 'tpl': Perl-style replacement with $1..$9
  badpos?: string; // for kind === 'strip_badpos'
  then?: RuleJson[]; // `if (s/../../g) { ...then... }` blocks
}

export interface MorphRuleJson {
  re: string;
  parts: ({ s: string } | { g: number; f?: 'lc' | 'lcfirst' })[];
  level: number;
  rootpos: string;
  replpos: string;
  poscompiled: string | null;
  /** The rule finds the standard word but not the form the text needs (a plural it has no model for): its note offers no fix. */
  nofix?: true;
  /** The rule applies only when what it leaves is a compound of two listed words (a prefix before a compound, CO17 2.1.7(c)). */
  compound?: true;
  /** The root the rule leaves should have been lenited (droch-príomhoide): reported as COMHSEIMHIU with the lenited word. */
  lenite?: true;
}

export interface TokenRuleJson {
  re: string;
  tag: string;
  tail: string;
}

export interface GramadoirData {
  // 7 frequency tiers: word -> grammar code chars. As objects, or in the site as flat
  // [word, codes, …] pairs (PackedWordList in src/lexicon.ts).
  lexicon: (Record<string, string> | string[])[];
  eile: Record<string, string> | string[];
  earraidi: Record<string, string>;
  pos: Record<string, string>; // code char -> tag like "<N pl=\"n\">"
  token: TokenRuleJson[];
  morph: MorphRuleJson[];
  grams: string[];
  nocombo: string[];
  messages: Record<string, string>;
  /**
   * Verbal nouns (data/verbal-nouns.json from BuNaMo, and data/verbal-nouns-extra.json), for the
   * VERBALNOUN placeholder in rules. Absent: the placeholder matches nothing.
   */
  verbalNouns?: string[];
  /**
   * BuNaMo's nouns (the n rows of data/forms.json: "nsg|gsg|npl|gpl|gender"), for the plural hint
   * (GramadoirOptions.pluralHint). Absent: every genitive the hint's pattern fits may be a plural.
   */
  nouns?: string[];
  rules: {
    aonchiall: RuleJson[];
    comhshuite: RuleJson[];
    giorr: RuleJson[];
    rialacha: RuleJson[];
    unigram: RuleJson[];
  };
}

export interface GrammarError {
  fromy: number;
  fromx: number;
  toy: number;
  tox: number;
  ruleId: string;
  msg: string;
  context: string; // sentence text with XML entities (&amp; &quot; &lt; &gt;)
  contextoffset: number;
  errorlength: number;
  errortext: string;
  /** Replacement suggestions for an unknown word (only with the fixSpelling option), most likely first. */
  suggestions?: string[];
  /** Why the rule applies: an id in data/reasons.json (grammar/reasons.tsv), when the rule has one. */
  reason?: string;
  /** The last of the flagged words when the tagger took several words as one (Baile Átha Cliath). */
  unit?: string;
  /** NEEDART: the article that is missing, and the flagged word it goes before (0: the first). */
  article?: { form: 'an' | 'na'; at: number };
  /** The note names the standard word, but not the form to put in the text: it offers no fix. */
  noFix?: true;
}
