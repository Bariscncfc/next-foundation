// expect: clean
import { serverApi } from "@/lib/api/server";
import { cachePolicy } from "@/lib/cache/policies";
import { defineCacheTags } from "@/lib/cache/tags";

const productTags = defineCacheTags("products");

export default async function Page() {
  const products = await serverApi.get<string[]>("/products", {
    ...cachePolicy.public({ revalidate: "hours", tags: [productTags.all()] }),
  });
  return <p>{products.length}</p>;
}
