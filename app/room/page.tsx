import { redirect } from 'next/navigation';

// The Puzzle Room is now called Practice.
export default function RoomRedirect() {
  redirect('/practice');
}
