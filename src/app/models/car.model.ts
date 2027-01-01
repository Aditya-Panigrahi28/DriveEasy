export interface Car {
  id: number;
  name: string;
  model: string;
  type: string;
  pricePerDay: number;
  seats: number;
  fuel: string;
  transmission: string;
  available: boolean;
  /** Wikimedia Commons photograph of this exact make/model; optional for older saved records. */
  imageUrl?: string;
}
