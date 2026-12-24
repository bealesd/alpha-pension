const TOAST_CONTAINER_ID = 'toast-container';
/** @type {WeakMap<HTMLDivElement, number>} */
const toastTimers = new WeakMap();

/**
 * @typedef {{message: string, type?: 'status' | 'error' | 'info', id?: string, duration?: number}} ToastOptions
 */

/**
 * @param {string | ToastOptions} messageOrOptions
 * @param {'status' | 'error' | 'info'} [type]
 * @param {string} [id]
 */
export function showToast(messageOrOptions, type = 'status', id) {
    const options = typeof messageOrOptions === 'string'
        ? { message: messageOrOptions, type, id }
        : messageOrOptions;
    const toastType = options.type ?? 'status';
    let container = document.getElementById(TOAST_CONTAINER_ID);

    if (!container) {
        container = document.createElement('div');
        container.id = TOAST_CONTAINER_ID;
        container.className = 'toast-container';
        container.setAttribute('role', 'region');
        container.setAttribute('aria-label', 'Notifications');
        document.body.appendChild(container);
    }

    const existingToast = options.id && [...container.querySelectorAll('.toast')]
        .find(toast => toast.getAttribute('data-toast-id') === options.id);
    if (existingToast) {
        existingToast.className = `toast toast-${toastType}`;
        existingToast.setAttribute('role', toastType === 'error' ? 'alert' : 'status');
        existingToast.setAttribute('aria-live', toastType === 'error' ? 'assertive' : 'polite');
        const existingText = existingToast.querySelector('.toast-message');
        if (existingText) existingText.textContent = options.message;
        scheduleToastRemoval(existingToast, container, options.duration);
        return;
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${toastType}`;
    if (options.id) toast.setAttribute('data-toast-id', options.id);
    toast.setAttribute('role', toastType === 'error' ? 'alert' : 'status');
    toast.setAttribute('aria-live', toastType === 'error' ? 'assertive' : 'polite');

    const text = document.createElement('span');
    text.className = 'toast-message';
    text.textContent = options.message;

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'toast-close';
    close.setAttribute('aria-label', 'Dismiss notification');
    close.textContent = '×';
    close.addEventListener('click', () => removeToast(toast, container));

    toast.append(text, close);
    container.appendChild(toast);
    scheduleToastRemoval(toast, container, options.duration);
}

/** @param {HTMLDivElement} toast @param {HTMLElement} container @param {number | undefined} duration */
function scheduleToastRemoval(toast, container, duration) {
    const existingTimer = toastTimers.get(toast);
    if (existingTimer !== undefined) window.clearTimeout(existingTimer);
    toastTimers.delete(toast);

    if (duration === undefined || duration <= 0) return;

    toastTimers.set(toast, window.setTimeout(() => removeToast(toast, container), duration));
}

/** @param {HTMLDivElement} toast @param {HTMLElement} container */
function removeToast(toast, container) {
    const timer = toastTimers.get(toast);
    if (timer !== undefined) window.clearTimeout(timer);
    toastTimers.delete(toast);
    toast.remove();
    if (!container.childElementCount) container.remove();
}

/** @param {string} id */
export function dismissToast(id) {
    const container = document.getElementById(TOAST_CONTAINER_ID);
    if (!container) return;

    container.querySelectorAll('.toast').forEach(toast => {
        if (toast.getAttribute('data-toast-id') === id) removeToast(/** @type {HTMLDivElement} */ (toast), container);
    });
}

/**
 * @param {HTMLInputElement | HTMLSelectElement} input
 */
export function updateFieldError(input) {
    let fieldError = input.parentElement?.querySelector(':scope > .field-error');

    if (!fieldError) {
        fieldError = document.createElement('span');
        fieldError.className = 'field-error';
        fieldError.setAttribute('aria-live', 'polite');
        input.after(fieldError);
    }

    if (!input.checkValidity()) {
        fieldError.textContent = input.validationMessage;
        fieldError.classList.add('is-visible');
    } else {
        fieldError.textContent = '';
        fieldError.classList.remove('is-visible');
    }
}
