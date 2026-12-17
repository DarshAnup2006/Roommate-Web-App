export const MAX_AMOUNT = 99_999_999.99;
export const MAX_WEEKS = 2_147_483_647;

/** Rounds to cents and makes sure the amount is positive and fits in the database. */
export function parseAmount(value: unknown) {
  const amount = Math.round(Number(value) * 100) / 100;
  if (!(amount >= 0.01 && amount <= MAX_AMOUNT)) {
    throw new Error("Please enter an amount between 0.01 and 99,999,999.99.");
  }
  return amount;
}

/** Weeks can be any whole number from 1 up to the largest integer the database can store. */
export function parseWeeks(value: unknown) {
  const weeks = Number(value);
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > MAX_WEEKS) {
    throw new Error("Weeks must be a whole number from 1 to 2,147,483,647.");
  }
  return weeks;
}

export function parseDifficulty(value: unknown) {
  const difficulty = Number(value);
  if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
    throw new Error("Difficulty must be a whole number from 1 to 5.");
  }
  return difficulty;
}
