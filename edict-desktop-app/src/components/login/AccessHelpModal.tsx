import {Button} from '../../design-system/primitives';
import {Modal} from '../Modal';

export function AccessHelpModal({open,onClose}:{open:boolean;onClose():void}){
  return <Modal open={open} title="Redefinição de senha" onClose={onClose}
    footer={<Button onClick={onClose}>Entendi</Button>}>
    <p>A redefinição de senha é realizada pelos responsáveis pela gestão de usuários do escritório. Entre em contato com eles para solicitar a alteração.</p>
  </Modal>;
}
