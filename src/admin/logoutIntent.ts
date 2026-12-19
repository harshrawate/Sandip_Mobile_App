/**
 * Set just before a user-initiated logout so the admin guard sends the now-anonymous user to the public home
 * instead of the login screen. A forced logout (failed token refresh) leaves it false and lands on login.
 */
let intentional = false;
export const markIntentionalLogout = (v = true) => {
  intentional = v;
};
export const isIntentionalLogout = () => intentional;
