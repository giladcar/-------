export interface FormattedQuantity {
  amount: number;
  unit: string;
  formattedAmount: string;
  formattedText: string;
}

const FRACTION_MAP: Array<{ value: number; symbol: string }> = [
  { value: 0.125, symbol: '⅛' },
  { value: 0.25, symbol: '¼' },
  { value: 1 / 3, symbol: '⅓' },
  { value: 0.375, symbol: '⅜' },
  { value: 0.5, symbol: '½' },
  { value: 0.625, symbol: '⅝' },
  { value: 2 / 3, symbol: '⅔' },
  { value: 0.75, symbol: '¾' },
  { value: 0.875, symbol: '⅞' },
];

export function formatReadableFraction(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  // מספרים גדולים/מדויקים נשארים עשרוניים עם מפרידי אלפים
  if (value >= 1000) {
    const rounded = Number(value.toFixed(3));
    return rounded.toLocaleString('en-US', { maximumFractionDigits: 3 });
  }

  const whole = Math.floor(value + 1e-6);
  const remainder = value - whole;

  if (remainder < 0.03) {
    return String(whole);
  }
  if (remainder > 0.97) {
    return String(whole + 1);
  }

  let closestSymbol = '';
  let minDiff = Infinity;
  for (const frac of FRACTION_MAP) {
    const diff = Math.abs(remainder - frac.value);
    if (diff < minDiff) {
      minDiff = diff;
      closestSymbol = frac.symbol;
    }
  }

  if (minDiff <= 0.045 && closestSymbol) {
    return whole > 0 ? `${whole}${closestSymbol}` : closestSymbol;
  }

  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, '');
}

function pluralizeHebrewUnit(amount: number, singular: string, plural: string): string {
  // עד 1 יחיד (½ כוס, 1 כף), מעל 1 ריבוי (1½ כוסות, 2 כפות)
  return amount > 1.001 ? plural : singular;
}

function isCleanCulinaryNumber(val: number): boolean {
  const whole = Math.floor(val + 1e-6);
  const rem = val - whole;
  if (rem < 0.03 || rem > 0.97) return true;
  return FRACTION_MAP.some((f) => Math.abs(rem - f.value) <= 0.04);
}

export function normalizeIngredientQuantity(rawAmount: number, rawUnit: string): FormattedQuantity {
  const cleanUnit = (rawUnit || '').trim();
  const lowerUnit = cleanUnit.toLowerCase();
  let amount = rawAmount;
  let unit = cleanUnit;

  // כפיות -> כפות (3 כפיות = 1 כף)
  if (['כפית', 'כפיות', 'tsp', 'teaspoon', 'teaspoons'].includes(lowerUnit)) {
    if (amount >= 3) {
      const asTablespoons = amount / 3;
      if (isCleanCulinaryNumber(asTablespoons)) {
        amount = asTablespoons;
        unit = pluralizeHebrewUnit(amount, 'כף', 'כפות');
      } else {
        unit = pluralizeHebrewUnit(amount, 'כפית', 'כפיות');
      }
    } else {
      unit = pluralizeHebrewUnit(amount, 'כפית', 'כפיות');
    }
  }
  // כפות -> כוסות (16 כפות = 1 כוס)
  else if (['כף', 'כפות', 'tbsp', 'tablespoon', 'tablespoons'].includes(lowerUnit)) {
    if (amount >= 4) {
      const asCups = amount / 16;
      if (isCleanCulinaryNumber(asCups)) {
        amount = asCups;
        unit = pluralizeHebrewUnit(amount, 'כוס', 'כוסות');
      } else {
        unit = pluralizeHebrewUnit(amount, 'כף', 'כפות');
      }
    } else {
      unit = pluralizeHebrewUnit(amount, 'כף', 'כפות');
    }
  }
  // כוסות -> יחיד/רבים תקני
  else if (['כוס', 'כוסות', 'cup', 'cups'].includes(lowerUnit)) {
    unit = pluralizeHebrewUnit(amount, 'כוס', 'כוסות');
  }
  // גרם -> ק"ג (1,000 גרם = 1 ק"ג)
  else if (['גרם', "ג'", 'g', 'gr', 'gram', 'grams'].includes(lowerUnit)) {
    if (amount >= 1000) {
      amount = amount / 1000;
      unit = 'ק"ג';
    } else {
      unit = 'גרם';
    }
  }
  // מ"ל -> ליטר (1,000 מ"ל = 1 ליטר)
  else if (['מ"ל', 'מל', 'ml', 'milliliter', 'milliliters'].includes(lowerUnit)) {
    if (amount >= 1000) {
      amount = amount / 1000;
      unit = 'ליטר';
    } else {
      unit = 'מ"ל';
    }
  }

  if (['קמצוץ', 'קמצוצים', 'pinch', 'pinches'].includes(lowerUnit)) {
    unit = 'קמצוץ';
  }

  const formattedAmount = formatReadableFraction(amount);
  const formattedText = unit ? `${formattedAmount} ${unit}` : formattedAmount;

  return {
    amount,
    unit,
    formattedAmount,
    formattedText,
  };
}
