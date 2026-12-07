// PasswordField — a TextField for passwords.
import TextField, { type TextFieldProps } from './TextField';

export default function PasswordField(props: Omit<TextFieldProps, 'type'>) {
  return <TextField {...props} type="password" />;
}
