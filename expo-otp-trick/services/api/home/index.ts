import { useQuery } from "@tanstack/react-query";
import client from "../index";

export interface HomeData {
  subjects?: {
    id: string;
    name: string;
    book_id: string;
  }[];
  onlyForYou?: any[];
  resumeLearning?: any[];
  recommendedNotes?: any[];
  uee?: Record<string, any>;
}

export const useHomeQuery = (grade: number = 9) => {
  return useQuery<HomeData>({
    queryKey: ["home", grade],
    queryFn: async () => {
      const response = await client.get(`/home?grade=${grade}`);
      return response.data;
    },
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
};

