import { closeDialog, useUi } from '../state/ui';
import { AskDialog } from './AskDialog';
import { CaptureReview } from './CaptureReview';
import { ChangesDialog } from './ChangesDialog';
import { CommandPalette } from './CommandPalette';
import { ExportDialog } from './ExportDialog';
import { HelpDialog } from './HelpDialog';
import { ImportDialog } from './ImportDialog';
import { NewProjectDialog } from './NewProjectDialog';

/** La ventana abierta, si hay alguna. Solo puede haber una. */
export function Dialogs() {
  const dialog = useUi((s) => s.dialog);
  switch (dialog?.type) {
    case 'new':
      return <NewProjectDialog onClose={closeDialog} />;
    case 'capture':
      return <ImportDialog onClose={closeDialog} />;
    case 'export':
      return <ExportDialog onClose={closeDialog} />;
    case 'palette':
      return <CommandPalette onClose={closeDialog} />;
    case 'help':
      return <HelpDialog onClose={closeDialog} />;
    case 'changes':
      return <ChangesDialog />;
    case 'review':
      return <CaptureReview key={dialog.capture.id} {...dialog} />;
    case 'ask':
      return <AskDialog key={dialog.title} {...dialog} />;
    default:
      return null;
  }
}
