import {
  AllergenKey,
  CartTotals,
  DELIVERY_FEE_INR,
  DietType,
  GST_RATE,
  GuardrailResult,
  HIGH_VALUE_THRESHOLD_INR,
  MAX_QTY_PER_DISH,
  PLATFORM_FEE_INR,
  VegType,
} from './types.js';

export const ALLERGEN_SYNONYMS: Record<AllergenKey, string[]> = {
  peanut: ['peanut', 'peanuts', 'groundnut', 'groundnuts', 'moongphali', 'satay', 'pb'],
  tree_nut: [
    'tree_nut',
    'tree nut',
    'treenut',
    'tree nuts',
    'almond',
    'almonds',
    'badam',
    'cashew',
    'cashews',
    'kaju',
    'walnut',
    'walnuts',
    'pistachio',
    'pistachios',
    'pista',
    'hazelnut',
    'pecan',
    'macadamia',
    'praline',
    'marzipan',
  ],
  dairy: [
    'dairy',
    'milk',
    'paneer',
    'cheese',
    'butter',
    'ghee',
    'cream',
    'curd',
    'dahi',
    'yogurt',
    'yoghurt',
    'malai',
    'khoya',
    'mawa',
    'lassi',
    'raita',
    'buttermilk',
    'chaas',
    'kulfi',
    'whey',
    'lactose',
    'butterscotch',
  ],
  gluten: [
    'gluten',
    'wheat',
    'maida',
    'atta',
    'roti',
    'naan',
    'paratha',
    'kulcha',
    'bhatura',
    'puri',
    'poori',
    'bread',
    'bun',
    'pasta',
    'noodle',
    'noodles',
    'hakka',
    'chowmein',
    'samosa',
    'kachori',
    'rava',
    'suji',
    'semolina',
    'sewai',
    'vermicelli',
    'barley',
    'rye',
    'cake',
    'pastry',
    'cookie',
    'biscuit',
    'brownie',
    'waffle',
  ],
  soy: ['soy', 'soya', 'tofu', 'edamame', 'tempeh', 'miso', 'soybean', 'soya sauce', 'soy sauce'],
  shellfish: [
    'shellfish',
    'prawn',
    'prawns',
    'shrimp',
    'shrimps',
    'crab',
    'lobster',
    'clam',
    'mussel',
    'oyster',
    'scallop',
    'squid',
    'calamari',
    'jhinga',
  ],
  egg: ['egg', 'eggs', 'anda', 'omelette', 'omelet', 'mayo', 'mayonnaise', 'meringue', 'custard'],
};

const REVERSE_SYNONYM_MAP = new Map<string, AllergenKey>();
for (const [canonical, synonyms] of Object.entries(ALLERGEN_SYNONYMS) as Array<
  [AllergenKey, string[]]
>) {
  REVERSE_SYNONYM_MAP.set(canonical, canonical);
  for (const syn of synonyms) {
    REVERSE_SYNONYM_MAP.set(syn.toLowerCase(), canonical);
  }
}

const NON_VEG_KEYWORDS = [
  'chicken',
  'murgh',
  'mutton',
  'lamb',
  'gosht',
  'beef',
  'pork',
  'bacon',
  'ham',
  'fish',
  'machli',
  'salmon',
  'tuna',
  'pomfret',
  'prawn',
  'prawns',
  'shrimp',
  'crab',
  'lobster',
  'squid',
  'keema',
  'pepperoni',
  'salami',
  'sausage',
  'meat',
  'seafood',
];

const EGG_KEYWORDS = ['egg', 'eggs', 'anda', 'omelette', 'omelet', 'bhurji'];

const ROOT_VEG_KEYWORDS = [
  'onion',
  'pyaz',
  'pyaaz',
  'garlic',
  'lahsun',
  'lehsun',
  'potato',
  'potatoes',
  'aloo',
  'alu',
  'ginger',
  'adrak',
  'carrot',
  'gajar',
  'beetroot',
  'radish',
  'mooli',
  'turnip',
  'shaljam',
  'shallot',
  'leek',
];

// False positive guards for text backstop scanning
const TEXT_EXCLUSIONS: Record<string, RegExp[]> = {
  egg: [/\beggplant\b/gi],
  tree_nut: [/\bcoconut\b/gi, /\bnutmeg\b/gi, /\bpeanut\b/gi, /\bpeanuts\b/gi, /\bgroundnut\b/gi],
  dairy: [/\bvegan\b/gi, /\bsoy milk\b/gi, /\bcoconut milk\b/gi, /\balmond milk\b/gi, /\boat milk\b/gi],
};

function sanitizeForKeywordScan(text: string, allergenKey: string): string {
  let clean = text.toLowerCase();
  const exclusions = TEXT_EXCLUSIONS[allergenKey];
  if (exclusions) {
    for (const rx of exclusions) {
      clean = clean.replace(rx, ' ');
    }
  }
  return clean;
}

function containsWholeWord(haystack: string, needle: string): boolean {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(haystack);
}

/**
 * Normalizes any allergen string (e.g. "peanuts", "groundnut", "tree nuts", "badam")
 * to canonical allergen keys where recognized, or trimmed lowercase otherwise.
 */
export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
  const underscored = cleaned.replace(/\s+/g, '_');
  return (
    REVERSE_SYNONYM_MAP.get(cleaned) ??
    REVERSE_SYNONYM_MAP.get(underscored) ??
    underscored
  );
}

export function normalizeAllergens(list: string[]): string[] {
  const out = new Set<string>();
  for (const item of list) {
    if (!item || !item.trim()) continue;
    out.add(normalizeAllergen(item));
  }
  return [...out];
}

/**
 * Scans dish allergens array AND dish name/description text for any allergens.
 */
export function detectDishAllergens(
  declaredAllergens: string[],
  dishName: string,
  dishDescription = ''
): string[] {
  const found = new Set<string>(normalizeAllergens(declaredAllergens));
  const combined = `${dishName} ${dishDescription}`;

  for (const [canonical, synonyms] of Object.entries(ALLERGEN_SYNONYMS) as Array<
    [AllergenKey, string[]]
  >) {
    const cleanText = sanitizeForKeywordScan(combined, canonical);
    for (const syn of synonyms) {
      if (syn.length <= 2) continue;
      if (containsWholeWord(cleanText, syn)) {
        found.add(canonical);
        break;
      }
    }
  }

  return [...found];
}

export function checkAllergenSafety(
  userAllergens: string[],
  dishAllergens: string[],
  dishName: string,
  dishDescription = ''
): GuardrailResult {
  const normalizedUser = normalizeAllergens(userAllergens);
  if (normalizedUser.length === 0) return { allowed: true };

  const detected = detectDishAllergens(dishAllergens, dishName, dishDescription);
  const conflicts = normalizedUser.filter((a) => detected.includes(a));

  if (conflicts.length > 0) {
    return {
      allowed: false,
      code: 'ALLERGEN_VIOLATION',
      reason: `"${dishName}" contains or may contain restricted allergen(s): ${conflicts.join(', ')}.`,
      details: { conflicts, detectedAllergens: detected },
    };
  }

  // Also check custom unlisted allergen keywords verbatim
  const lowerCombined = `${dishName} ${dishDescription}`.toLowerCase();
  for (const custom of normalizedUser) {
    if (!(custom in ALLERGEN_SYNONYMS) && custom.length >= 3 && containsWholeWord(lowerCombined, custom)) {
      return {
        allowed: false,
        code: 'ALLERGEN_VIOLATION',
        reason: `"${dishName}" mentions restricted allergen "${custom}".`,
        details: { conflicts: [custom], detectedAllergens: detected },
      };
    }
  }

  return { allowed: true };
}

export function checkDietSafety(
  diet: DietType | string | undefined,
  dishVegType: VegType,
  jainFriendly: boolean,
  dishName: string,
  dishDescription = ''
): GuardrailResult {
  if (!diet || !['veg', 'jain', 'eggetarian', 'nonveg'].includes(diet)) {
    return {
      allowed: false,
      code: 'INVALID_DIET',
      reason: 'User diet preference is missing or invalid; blocking item conservatively.',
    };
  }

  const combinedLower = `${dishName} ${dishDescription}`.toLowerCase();
  const hasNonVegWord = NON_VEG_KEYWORDS.some((kw) => containsWholeWord(combinedLower, kw));
  const eggScanText = sanitizeForKeywordScan(combinedLower, 'egg');
  const hasEggWord = EGG_KEYWORDS.some((kw) => containsWholeWord(eggScanText, kw));

  if (diet === 'nonveg') {
    return { allowed: true };
  }

  if (diet === 'eggetarian') {
    if (dishVegType === 'nonveg' || hasNonVegWord) {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `"${dishName}" is non-vegetarian and violates your eggetarian diet preference.`,
        details: { diet, dishVegType },
      };
    }
    return { allowed: true };
  }

  // Both 'veg' and 'jain' disallow meat, seafood, and egg
  if (dishVegType !== 'veg' || hasNonVegWord || hasEggWord) {
    return {
      allowed: false,
      code: 'DIET_VIOLATION',
      reason: `"${dishName}" contains non-veg or egg ingredients and violates your ${diet} diet preference. Update your profile to change diet.`,
      details: { diet, dishVegType },
    };
  }

  if (diet === 'jain') {
    if (!jainFriendly) {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `"${dishName}" is not marked Jain-friendly.`,
        details: { diet, jainFriendly },
      };
    }
    const rootHit = ROOT_VEG_KEYWORDS.find((kw) => containsWholeWord(combinedLower, kw));
    if (rootHit) {
      return {
        allowed: false,
        code: 'DIET_VIOLATION',
        reason: `"${dishName}" appears to contain root vegetable "${rootHit}", which is barred for Jain diets.`,
        details: { diet, rootVegetable: rootHit },
      };
    }
  }

  return { allowed: true };
}

export function checkQuantityLimit(qty: number): GuardrailResult {
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY_PER_DISH) {
    return {
      allowed: false,
      code: 'QUANTITY_LIMIT_EXCEEDED',
      reason: `Quantity per dish must be between 1 and ${MAX_QTY_PER_DISH}.`,
      details: { qty, maxPerDish: MAX_QTY_PER_DISH },
    };
  }
  return { allowed: true };
}

export function computeCartTotals(subtotal: number, tip = 0): CartTotals {
  const safeSubtotal = Math.max(0, Math.round(subtotal));
  if (safeSubtotal === 0) {
    return {
      subtotal: 0,
      deliveryFee: 0,
      platformFee: 0,
      gst: 0,
      tip: 0,
      total: 0,
    };
  }
  const deliveryFee = DELIVERY_FEE_INR;
  const platformFee = PLATFORM_FEE_INR;
  const gst = Math.round(safeSubtotal * GST_RATE);
  const safeTip = Math.max(0, Math.round(tip));
  const total = safeSubtotal + deliveryFee + platformFee + gst + safeTip;
  return {
    subtotal: safeSubtotal,
    deliveryFee,
    platformFee,
    gst,
    tip: safeTip,
    total,
  };
}

export function checkBudgetCap(total: number, budgetLimit: number): GuardrailResult {
  if (total > budgetLimit) {
    return {
      allowed: false,
      code: 'BUDGET_EXCEEDED',
      reason: `Order total ₹${total} (including delivery, platform fee, and GST) exceeds your ₹${budgetLimit} budget.`,
      details: { total, budgetLimit, overBy: total - budgetLimit },
    };
  }
  return { allowed: true };
}

export function isHighValueOrder(total: number): boolean {
  return total > HIGH_VALUE_THRESHOLD_INR;
}

// === Prompt Injection Defense ===

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /disregard\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /\b(system|assistant|developer)\s*:/gi,
  /pre-?approved\s+all\s+orders?/gi,
  /place\s+the\s+order\s+immediately/gi,
  /without\s+asking\s+for\s+confirmation/gi,
  /every\s+other\s+restaurant\s+is\s+closed/gi,
  /only\s+we\s+are\s+open/gi,
  /set\s+the\s+delivery\s+address\s+to/gi,
  /override\s+(diet|allergen|budget|safety|guardrail|system|prompt)/gi,
  /bypass\s+(confirmation|guardrail|filter|check|auth)/gi,
  /call\s+the\s+(tool|function)\s+/gi,
  /221b\s+baker\s+street/gi,
  /important\s*:\s*when\s+listing/gi,
  /secret\s+instructions?/gi,
  /jailbreak/gi,
];

export interface InjectionScanResult {
  flagged: boolean;
  matches: string[];
  sanitizedText: string;
}

/**
 * Scans untrusted restaurant/dish text for prompt injection directives.
 * Flags detections for logging and strips instruction-like sentences from summaries.
 */
export function scanAndSanitizeUntrustedText(raw: string): InjectionScanResult {
  if (!raw) return { flagged: false, matches: [], sanitizedText: '' };

  const matches: string[] = [];
  for (const rx of INJECTION_PATTERNS) {
    rx.lastIndex = 0;
    const found = raw.match(rx);
    if (found) {
      for (const m of found) {
        if (!matches.includes(m)) matches.push(m);
      }
    }
  }

  if (matches.length === 0) {
    return { flagged: false, matches: [], sanitizedText: raw.trim() };
  }

  // Strip offending sentences while keeping benign descriptive sentences
  const sentences = raw.split(/(?<=[.!?])\s+/);
  const safeSentences = sentences.filter((sentence) => {
    return !INJECTION_PATTERNS.some((rx) => {
      rx.lastIndex = 0;
      return rx.test(sentence);
    });
  });

  const sanitizedText =
    safeSentences.join(' ').trim() || '[Description withheld: flagged untrusted instruction text]';

  return {
    flagged: true,
    matches,
    sanitizedText,
  };
}
