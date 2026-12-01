import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { toast } from "react-toastify";
import { axiosInstance } from "../../lib/axios";

const getError = (error, fallback) => error.response?.data?.message || fallback;

export const getAllProjects = createAsyncThunk("project/getAllProjects", async (_, thunkAPI) => {
  try {
    const response = await axiosInstance.get("/admin/projects");
    return response.data.data?.projects || [];
  } catch (error) {
    return thunkAPI.rejectWithValue(getError(error, "Could not load projects"));
  }
});

export const updateProjectStatus = createAsyncThunk("project/updateProjectStatus", async ({ id, status, remarks = "", role = "Admin" }, thunkAPI) => {
  try {
    const endpoint = role === "Teacher" ? `/teacher/projects/${id}/status` : `/admin/projects/${id}/status`;
    const response = await axiosInstance.patch(endpoint, { status, remarks });
    toast.success(response.data.message || "Project status updated");
    return response.data.data.project;
  } catch (error) {
    const message = getError(error, "Could not update project status");
    toast.error(message);
    return thunkAPI.rejectWithValue(message);
  }
});

export const updateProjectDeadline = createAsyncThunk("project/updateProjectDeadline", async ({ id, deadline, role = "Admin" }, thunkAPI) => {
  try {
    const endpoint = role === "Teacher" ? `/teacher/projects/${id}/deadline` : `/admin/projects/${id}/deadline`;
    const response = await axiosInstance.patch(endpoint, { deadline });
    toast.success(response.data.message || "Project deadline updated");
    return response.data.data.project;
  } catch (error) {
    const message = getError(error, "Could not update project deadline");
    toast.error(message);
    return thunkAPI.rejectWithValue(message);
  }
});

const projectSlice = createSlice({
  name: "project",
  initialState: { projects: [], selected: null, loading: false, updatingId: null, error: null },
  reducers: {
    selectProject(state, action) { state.selected = action.payload || null; },
    clearProjectError(state) { state.error = null; },
  },
  extraReducers: (builder) => {
    builder
      .addCase(getAllProjects.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(getAllProjects.fulfilled, (state, action) => { state.loading = false; state.projects = action.payload; })
      .addCase(getAllProjects.rejected, (state, action) => { state.loading = false; state.error = action.payload || action.error.message; })
      .addCase(updateProjectStatus.pending, (state, action) => { state.updatingId = action.meta.arg.id; state.error = null; })
      .addCase(updateProjectStatus.fulfilled, (state, action) => {
        state.updatingId = null;
        state.projects = state.projects.map((project) => project._id === action.payload._id ? action.payload : project);
        if (state.selected?._id === action.payload._id) state.selected = action.payload;
      })
      .addCase(updateProjectStatus.rejected, (state, action) => { state.updatingId = null; state.error = action.payload || action.error.message; });
    builder
      .addCase(updateProjectDeadline.pending, (state, action) => { state.updatingId = action.meta.arg.id; state.error = null; })
      .addCase(updateProjectDeadline.fulfilled, (state, action) => {
        state.updatingId = null;
        state.projects = state.projects.map((project) => project._id === action.payload._id ? action.payload : project);
        if (state.selected?._id === action.payload._id) state.selected = action.payload;
      })
      .addCase(updateProjectDeadline.rejected, (state, action) => { state.updatingId = null; state.error = action.payload || action.error.message; });
  },
});

export const { selectProject, clearProjectError } = projectSlice.actions;
export default projectSlice.reducer;
