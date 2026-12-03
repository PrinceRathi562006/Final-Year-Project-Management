import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { axiosInstance } from "../../lib/axios";
import "./GroupCategoriesPage.css";

const paths = { Admin: "/admin", Teacher: "/teacher" };

export default function GroupCategoriesPage({ role }) {
  const root = paths[role];
  const [categories, setCategories] = useState([]);
  const [name, setName] = useState("");
  const [edits, setEdits] = useState({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await axiosInstance.get(root + "/group-categories");
      setCategories(response.data.data.categories || []);
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not load categories");
    } finally {
      setLoading(false);
    }
  }, [root]);

  useEffect(() => { load(); }, [load]);

  const create = async (event) => {
    event.preventDefault();
    try {
      await axiosInstance.post(root + "/group-categories", { name });
      setName("");
      toast.success("Category created");
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not create category");
    }
  };

  const update = async (category) => {
    try {
      await axiosInstance.patch(root + "/group-categories/" + category._id, { name: edits[category._id] ?? category.name });
      toast.success("Category updated");
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not update category");
    }
  };

  const remove = async (category) => {
    if (category.groupCount > 0) {
      toast.info("Reassign this category's groups before deleting it");
      return;
    }
    try {
      await axiosInstance.delete(root + "/group-categories/" + category._id);
      toast.success("Category deleted");
      load();
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not delete category");
    }
  };

  return <main className="category-page">
    <header><span>GROUP ORGANIZATION</span><h1>Group categories</h1><p>Create reusable categories, then assign them to as many groups as needed.</p></header>
    <form className="category-create" onSubmit={create}>
      <label>New category name<input required maxLength="120" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. B.Tech CSE 5th Sem section B student" /></label>
      <button type="submit">Create category</button>
    </form>
    <section className="category-list"><h2>Available categories <span>{categories.length}</span></h2>
      {loading ? <p>Loading categories...</p> : categories.length ? categories.map((category) => <form className="category-row" key={category._id} onSubmit={(event) => { event.preventDefault(); update(category); }}>
        <label><span className="sr-only">Category name</span><input required maxLength="120" value={edits[category._id] ?? category.name} onChange={(event) => setEdits((current) => ({ ...current, [category._id]: event.target.value }))} /><small>{category.groupCount || 0} {(category.groupCount || 0) === 1 ? "group" : "groups"} assigned</small></label>
        <button type="submit">Save</button>
        <button type="button" className="category-delete" disabled={category.groupCount > 0} title={category.groupCount > 0 ? "Reassign groups before deleting" : "Delete category"} onClick={() => remove(category)}>Delete</button>
      </form>) : <p>No categories yet. Create one above.</p>}
    </section>
  </main>;
}
