const TOAST_CONTAINER_ID = 'toast-container';

/**
 * @param {string} message
 * @param {'status' | 'error'} [type]
 * @param {string} [id]
 */
export function showToast(message, type = 'status', id) {
    let container = document.getElementById(TOAST_CONTAINER_ID);

    if (!container) {
        container = document.createElement('div');
        container.id = TOAST_CONTAINER_ID;
        container.className = 'toast-container';
        container.setAttribute('role', 'region');
        container.setAttribute('aria-label', 'Notifications');
        document.body.appendChild(container);
    }

    const existingToast = id && [...container.querySelectorAll('.toast')]
        .find(toast => toast.getAttribute('data-toast-id') === id);
    if (existingToast) {
        existingToast.className = `toast toast-${type}`;
        existingToast.setAttribute('role', type === 'error' ? 'alert' : 'status');
        existingToast.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
        const existingText = existingToast.querySelector('.toast-message');
        if (existingText) existingText.textContent = message;
        return;
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    if (id) toast.setAttribute('data-toast-id', id);
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');

    const text = document.createElement('span');
    text.className = 'toast-message';
    text.textContent = message;

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'toast-close';
    close.setAttribute('aria-label', 'Dismiss notification');
    close.textContent = '×';
    close.addEventListener('click', () => {
        toast.remove();
        if (!container.childElementCount) container.remove();
    });

    toast.append(text, close);
    container.appendChild(toast);
}

/** @param {string} id */
export function dismissToast(id) {
    const container = document.getElementById(TOAST_CONTAINER_ID);
    if (!container) return;

    container.querySelectorAll('.toast').forEach(toast => {
        if (toast.getAttribute('data-toast-id') === id) toast.remove();
    });

    if (!container.childElementCount) container.remove();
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
