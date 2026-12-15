import { redirect } from 'next/navigation';

// The old 3D snake was replaced by Serpent.
export default function OldSnakeRedirect() {
  redirect('/games/snake');
}
