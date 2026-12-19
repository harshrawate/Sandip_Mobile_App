import { render, screen } from '@testing-library/react-native';
import Index from '../../app/index';

test('home placeholder shows shop name', async () => {
  await render(<Index />);
  expect(screen.getByText('Sandip Mobile')).toBeTruthy();
});
