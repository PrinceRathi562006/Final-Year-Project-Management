import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { toast } from "react-toastify";
import { axiosInstance } from "../../lib/axios";

const getError = (error, fallback) => error.response?.data?.message || fallback;

export const getDeadlines = createAsyncThunk("deadline/getAll", async (_, thunkAPI) => {
  try {
    const response = await axiosInstance.get("/admin/deadlines");
    return response.data.data?.deadlines || [];
  } catch (error) {
    return thunkAPI.rejectWithValue(getError(error, "Could not load deadlines"));
  }
});

export const createDeadline = createAsyncThunk("deadline/create", async (data, thunkAPI) => {
  try {
    const response = await axiosInstance.post("/admin/deadlines", data);
    toast.success(response.data.message || "Deadline created");
    return response.data.data.deadline;
  } catch (error) {
    const message = getError(error, "Could not create deadline");
    toast.error(message);
    return thunkAPI.rejectWithValue(message);
  }
});

export const updateDeadline = createAsyncThunk("deadline/update", async ({ id, data }, thunkAPI) => {
  try {
    const response = await axiosInstance.patch(`/admin/deadlines/${id}`, data);
    toast.success(response.data.message || "Deadline updated");
    return response.data.data.deadline;
  } catch (error) {
    const message = getError(error, "Could not update deadline");
    toast.error(message);
    return thunkAPI.rejectWithValue(message);
  }
});

export const deleteDeadline = createAsyncThunk("deadline/delete", async (id, thunkAPI) => {
  try {
    const response = await axiosInstance.delete(`/admin/deadlines/${id}`);
    toast.success(response.data.message || "Deadline deleted");
    return id;
  } catch (error) {
    const message = getError(error, "Could not delete deadline");
    toast.error(message);
    return thunkAPI.rejectWithValue(message);
  }
});

const deadlineSlice = createSlice({
  name: "deadline",
  initialState: { deadlines: [], nearby: [], selected: null, loading: false, saving: false, deletingId: null, error: null },
  reducers: {
    selectDeadline(state, action) { state.selected = action.payload || null; },
    clearDeadlineError(state) { state.error = null; },
  },
  extraReducers: (builder) => {
    builder
      .addCase(getDeadlines.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(getDeadlines.fulfilled, (state, action) => { state.loading = false; state.deadlines = action.payload; state.nearby = action.payload.filter((item) => new Date(item.dueDate) >= new Date()).slice(0, 5); })
      .addCase(getDeadlines.rejected, (state, action) => { state.loading = false; state.error = action.payload || action.error.message; })
      .addCase(createDeadline.pending, (state) => { state.saving = true; state.error = null; })
      .addCase(createDeadline.fulfilled, (state, action) => { state.saving = false; state.deadlines.push(action.payload); state.deadlines.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate)); })
      .addCase(createDeadline.rejected, (state, action) => { state.saving = false; state.error = action.payload || action.error.message; })
      .addCase(updateDeadline.pending, (state) => { state.saving = true; state.error = null; })
      .addCase(updateDeadline.fulfilled, (state, action) => { state.saving = false; state.deadlines = state.deadlines.map((item) => item._id === action.payload._id ? action.payload : item).sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate)); if (state.selected?._id === action.payload._id) state.selected = action.payload; })
      .addCase(updateDeadline.rejected, (state, action) => { state.saving = false; state.error = action.payload || action.error.message; })
      .addCase(deleteDeadline.pending, (state, action) => { state.deletingId = action.meta.arg; state.error = null; })
      .addCase(deleteDeadline.fulfilled, (state, action) => { state.deletingId = null; state.deadlines = state.deadlines.filter((item) => item._id !== action.payload); if (state.selected?._id === action.payload) state.selected = null; })
      .addCase(deleteDeadline.rejected, (state, action) => { state.deletingId = null; state.error = action.payload || action.error.message; });
  },
});

export const { selectDeadline, clearDeadlineError } = deadlineSlice.actions;
export default deadlineSlice.reducer;
