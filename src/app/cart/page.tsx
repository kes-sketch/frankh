import { getCachedShippingZones } from '@/lib/cache';
import CartClient from './CartClient';

export default async function CartPage() {
  const zones = await getCachedShippingZones();
  return <CartClient zones={zones} />;
}
