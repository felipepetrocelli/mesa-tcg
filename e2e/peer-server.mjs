// Servidor PeerJS local para os testes de sala online (porta 9000).
import { PeerServer } from 'peer'
PeerServer({ port: 9000, host: '127.0.0.1', path: '/' }, () => console.log('peer on 9000'))
