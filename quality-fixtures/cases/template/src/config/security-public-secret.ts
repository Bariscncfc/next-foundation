// expect: no-restricted-syntax
export const leakedSecret = process.env.NEXT_PUBLIC_STRIPE_SECRET_KEY;
