import { createContext, useContext } from "react";

export interface Product {
  id: string;
  name: string;
  price: number;
  image?: string | string[];
  description?: string;
  category?: string;
  originalPrice?: number;
  isNew?: boolean;
  producerId?: string;
  inStock?: boolean;
  weightGrams?: number;
  heightCm?: number;
  widthCm?: number;
  lengthCm?: number;
  checkoutStatus?: "draft" | "available" | "paused";
}

interface WishlistContextType {
  wishlist: Product[];
  toggleWishlist: (product: Product) => void;
  isInWishlist: (productId: string) => boolean;
  clearWishlist: () => void;
  removeItem: (productId: string) => void;
  isOpen: boolean;
  openWishlist: () => void;
  closeWishlist: () => void;
}

export const WishlistContext = createContext<WishlistContextType | undefined>(undefined);

export const useWishlist = () => {
  const context = useContext(WishlistContext);
  if (!context) throw new Error('useWishlist deve ser usado com WishlistProvider');
  return context;
};
