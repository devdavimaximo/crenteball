/**
 * Tuning for the strike: the ball that comes, and what each contact does to it.
 *
 * The aim is surgical. Where he points is where the ball sets off, always, and
 * no attribute or dice roll moves it. Everything else is decided by *where on
 * the ball* he connects: under it and it climbs, over it and it runs along the
 * grass, off to a side and it bends.
 */

/** The ball that rolls in, in units of half the strike area. */
export const DELIVERY_BALL_RADIUS = 0.3;
/** How small it looks when it appears, against its size within reach. */
export const DELIVERY_FAR_SCALE = 0.4;
/** Fraction of the delivery at which it has fully arrived. */
export const DELIVERY_ARRIVES_AT = 0.42;

/**
 * Time to connect, in seconds, from a calm delivery to a frantic one.
 *
 * What separates the two is pressure that composure does not absorb. This is
 * where devotion is felt: the occasion never bends his aim, it hurries the
 * ball — and a man at peace sees it slowly.
 */
export const DELIVERY_SECONDS = { calm: 2.7, frantic: 1.55 };
/** Sideways sway of the ball as it comes. */
export const DELIVERY_SWAY = { calm: 0.1, frantic: 0.34 };
export const DELIVERY_SWAY_TURNS = { min: 0.7, max: 1.6 };
/** Share of the occasion felt however calm he is: no ball comes dead straight. */
export const DELIVERY_BASE_NERVES = 0.1;

/** A touch this far outside the ball still connects, on its very edge. */
export const CONTACT_FORGIVENESS = 1.12;

/** Launch angle of a clean strike through the middle, in degrees. */
export const CENTRE_ELEVATION = 7;
/** Launch angle of a strike right under the ball. */
export const MAX_ELEVATION = 42;
/** Above 1, the first centimetres under the centre lift it only a little. */
export const ELEVATION_CURVE = 1.5;
/** From this far above the centre, the ball never leaves the grass. */
export const GROUND_CONTACT = 0.45;
/**
 * Power's price. The harder he hits, the more height a contact gives: a soft
 * ball forgives, a hammered one goes over the bar. Technique — finishing for a
 * shot, passing for the rest — is what keeps a hammered ball down.
 */
export const ELEVATION_SOFT = 0.75;
export const ELEVATION_HARD = { raw: 1.4, polished: 1.05 };
/** Speed lost by a contact on the very edge of the ball. */
export const EDGE_SPEED_LOSS = 0.3;

/**
 * Launch speed, in m/s. One scale for every ball he strikes: the same pull is
 * always the same speed, and a pull to the limit is all the strength he has.
 * Strength is the only thing that raises the ceiling, and it is trained.
 */
export const MIN_LAUNCH_SPEED = 10;
export const TOP_SPEED = { weakest: 19, strongest: 36 };

/** How fast full side spin turns the ball, in radians per second. */
export const CURL_RATE = 0.6;
/** Curl is dribbling's share of the strike: technique makes it bite. */
export const CURL_SKILL = { min: 0.6, max: 1.4 };
