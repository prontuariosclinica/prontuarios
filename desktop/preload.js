// Ponte segura entre as telas do sistema e o computador (impressora e arquivos).
// Só é liberada para o endereço oficial do sistema.
const { contextBridge, ipcRenderer } = require('electron');

const info = ipcRenderer.sendSync('info');
if (location.origin === info.origem || location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('prontuarios', {
    versao: info.versao,
    imprimir: (opcoes) => ipcRenderer.invoke('imprimir', opcoes),
    impressoras: () => ipcRenderer.invoke('impressoras'),
    salvarArquivo: (nome, bytes) => ipcRenderer.invoke('salvar-arquivo', nome, bytes),
    recarregar: () => ipcRenderer.invoke('recarregar'),
  });
}
