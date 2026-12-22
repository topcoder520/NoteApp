import { showFailToast, showSuccessToast, showToast } from 'vant';

/**
 * Compatibility facade kept while older views are migrated in place.
 * New code should import the named Vant helpers directly.
 */
export const Toast = Object.assign((message, options) => showToast(message, options), {
  fail: (message, options) => showFailToast(message, options),
  success: (message, options) => showSuccessToast(message, options),
});

export default Toast;
