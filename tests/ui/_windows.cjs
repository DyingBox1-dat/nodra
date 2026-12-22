// Un Windows de mentira para probar en Chrome lo que solo hace el programa: contesta a las
// peticiones de la página con las acciones que da cada prueba.
async function connectWindows(page, actions) {
  const reply = (data) => page.evaluate((value) => window.__reply(value), data).catch(() => {});
  await page.context().exposeBinding('__windows', async (_, { action, request, ...data }) => {
    try {
      await reply({ request, ...(await actions[action](data)) });
    } catch (error) {
      await reply({ request, error: error.message });
    }
  });
  await page.addInitScript(() => {
    const listeners = [];
    window.chrome = window.chrome || {};
    window.chrome.webview = {
      postMessage: (message) => window.__windows(message),
      addEventListener: (_, listener) => listeners.push(listener),
    };
    window.__reply = (data) => listeners.forEach((listener) => listener({ data }));
  });
  return reply;
}
module.exports = { connectWindows };
