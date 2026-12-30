/// <reference lib="webworker" />
// Worker de One Piece: o reconhecimento (recog.ts) com o índice de cartas embutido.
import featsData from '../../data/cardFeats.json'
import pathsData from '../../data/cardPaths.json'
import { setIndex } from './recog'

export * from './recog'

const bin = atob(featsData.feats)
const feats = new Int8Array(bin.length)
for (let i = 0; i < bin.length; i++) feats[i] = (bin.charCodeAt(i) << 24) >> 24
setIndex(pathsData.ids.split(','), feats)
