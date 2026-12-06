import { getCachedShippingZones, getCachedServiceProducts } from '@/lib/cache';
import CartClient from './CartClient';

export default async function CartPage() {
  const [zones, serviceAddons] = await Promise.all([
    getCachedShippingZones(),
    getCachedServiceProducts(),
  ]);
  return <CartClient zones={zones} serviceAddons={serviceAddons} />;
}
