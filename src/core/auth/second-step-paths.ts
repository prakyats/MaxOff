/**
 * Where two-step sign-in's own screens go (v7.5, ADR-0019). Apart from `paths.ts`, which every page loads:
 * these load with the screens that use them.
 */

/**
 * The code at sign-in, and setting the authenticator app up. It needs the session the password opened,
 * so it is not public.
 */
export const SECOND_STEP_PATH = "/second-step";
/** Turning it on: the Owner from Settings, an Admin from Me. */
export const SECOND_STEP_SETUP_PATH = `${SECOND_STEP_PATH}?setup=1`;
/** Settings → Sign-in: the Owner's switch for it. */
export const SIGN_IN_SETTINGS_PATH = "/settings/sign-in";
export const SET_PASSWORD_PATH = "/set-password";
export const ME_PATH = "/me";
