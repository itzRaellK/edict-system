import { Fragment, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Button } from '../design-system/primitives';
import type { IconName } from './Icon';

type ViewOption<Id extends string> = {
  id: Id;
  label: string;
  detail?: ReactNode;
  buttonProps?: Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'onDragOver' | 'onDrop'>;
} & ({ iconOnly: true; icon: IconName } | { iconOnly?: false; icon?: IconName });

interface ViewSwitcherProps<Id extends string> {
  label: string;
  value: Id;
  options: readonly ViewOption<Id>[];
  onSelect(id: Id): void;
  className?: string;
  separator?: string;
}

export function ViewSwitcher<Id extends string>({ label, value, options, onSelect, className, separator }: ViewSwitcherProps<Id>) {
  return <div role="group" aria-label={label} className={className}>
    {options.map((option, index) => {
      const props = {
        ...option.buttonProps,
        'aria-pressed': value === option.id,
        onClick: () => onSelect(option.id),
      };
      return <Fragment key={option.id}>
        {index > 0 && separator && <span aria-hidden="true">{separator}</span>}
        {option.iconOnly ? <Button {...props} iconOnly icon={option.icon} label={option.label} /> :
          <Button {...props} variant="bare" icon={option.icon}><span>{option.label}</span>{option.detail}</Button>}
      </Fragment>;
    })}
  </div>;
}
