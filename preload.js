// preload.js — ponte mínima e segura entre o Electron e o renderer
// (contextIsolation permanece ativo; nada do Node é exposto diretamente).

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('appLifecycle', {
  // Chamado quando o usuário fecha a janela. O callback deve devolver uma
  // Promise; a janela só fecha quando ela terminar (ou após o limite do main).
  onBeforeClose(callback) {
    ipcRenderer.on('app:before-close', async () => {
      try {
        await callback();
      } catch (err) {
        console.error('[preload] Falha ao salvar antes de fechar:', err);   // fecha mesmo assim
      } finally {
        ipcRenderer.send('app:close-ready');
      }
    });
  },
});

// Links externos: a tela pede confirmação e então pede ao processo principal
// para abrir no navegador (nada do Node é exposto, só estes três pedidos).
contextBridge.exposeInMainWorld('appLinks', {
  listBrowsers: () => ipcRenderer.invoke('links:list-browsers'),
  open: (url, browserId) => ipcRenderer.invoke('links:open', { url, browserId }),
  onOpenRequest(callback) {
    ipcRenderer.on('link:open-request', (_event, url) => callback(url));
  },
});
