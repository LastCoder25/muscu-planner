/** Un envoi sans réponse ne doit pas bloquer l'écran : au bout de ce délai, on rend la main.
 *  S'il aboutit quand même plus tard, le réessai retombe sur le même identifiant. */
const SEND_TIMEOUT_MS = 15_000;

export function within<T>(sent: Promise<T>): Promise<T> {
  return new Promise<T>((ok, ko) => {
    const late = setTimeout(() => ko(new Error('sans réponse')), SEND_TIMEOUT_MS);
    sent.then(ok, ko).finally(() => clearTimeout(late));
  });
}
