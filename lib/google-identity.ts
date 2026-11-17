export interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdentityApi {
  accounts: {
    id: {
      initialize: (options: {
        client_id: string;
        callback: (response: GoogleCredentialResponse) => void;
        auto_select?: boolean;
        cancel_on_tap_outside?: boolean;
        use_fedcm_for_prompt?: boolean;
      }) => void;
      prompt: (listener?: (notification: { isNotDisplayed: () => boolean }) => void) => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentityApi;
  }
}

export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '';

let scriptPromise: Promise<void> | null = null;

/** Lazily loads the Google Identity Services script (only when configured). */
export function loadGoogleIdentity(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.google?.accounts?.id) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-identity]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Google script failed to load.')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.googleIdentity = 'true';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Google script failed to load.'));
    document.head.appendChild(script);
  });

  return scriptPromise;
}

/** Opens Google's account chooser and resolves with the ID token credential. */
export function requestGoogleCredential(clientId: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    loadGoogleIdentity()
      .then(() => {
        const api = window.google?.accounts?.id;
        if (!api) {
          reject(new Error('Google sign-in is unavailable right now.'));
          return;
        }
        let settled = false;
        api.initialize({
          client_id: clientId,
          auto_select: false,
          cancel_on_tap_outside: true,
          callback: (response) => {
            if (settled) return;
            settled = true;
            if (response?.credential) resolve(response.credential);
            else reject(new Error('Google sign-in was cancelled.'));
          },
        });
        api.prompt((notification) => {
          if (settled) return;
          if (notification?.isNotDisplayed?.()) {
            settled = true;
            reject(
              new Error(
                'Google sign-in could not open. Allow pop-ups for this site and try again.'
              )
            );
          }
        });
      })
      .catch((error: Error) => reject(error));
  });
}
