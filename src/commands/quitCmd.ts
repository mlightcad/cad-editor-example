import { AcEdCommand } from '@mlightcad/cad-simple-viewer'

import { store } from '../store'

/**
 * Command to close the CAD editor and return to the landing screen.
 */
export class AcApQuitCmd extends AcEdCommand {
  async execute() {
    store.selectedFile = null
    store.selectedUrl = null
    store.isNewDrawing = false
  }
}
