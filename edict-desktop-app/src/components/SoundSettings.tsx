import { useExperience } from '../feedback/ExperienceProvider';
import { Button, IconButton } from '../design-system/primitives';

export function SoundSettings() {
  const { sound, toggleSound, play } = useExperience();
  return <>
    <IconButton label="Configurações de som" icon={sound ? 'sound' : 'muted'} popoverTarget="edict-sound-menu" aria-haspopup="dialog" />
    <div id="edict-sound-menu" popover="auto" className="glass-surface sound-menu" role="dialog" aria-label="Configurações de som">
      <strong>Som</strong>
      <Button variant="text" role="switch" aria-checked={sound} onClick={toggleSound}>{sound ? 'Silenciar efeitos sonoros' : 'Ativar efeitos sonoros'}</Button>
      <Button variant="secondary" disabled={!sound} onClick={() => play('success')}>Testar som</Button>
    </div>
  </>;
}
