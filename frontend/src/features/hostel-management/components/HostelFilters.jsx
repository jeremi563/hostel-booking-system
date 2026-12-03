export default function HostelFilters({
  searchTerm,
  onSearchTermChange,
  onSubmit,
  onClear,
  isSearchActive,
}) {
  function handleSubmit(event) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <form className="hostel-filters" role="search" onSubmit={handleSubmit}>
      <label className="hostel-filters__label" htmlFor="hostel-search">
        Search hostels
      </label>
      <div className="hostel-filters__controls">
        <input
          className="hostel-filters__input"
          id="hostel-search"
          name="q"
          type="search"
          value={searchTerm}
          onChange={(event) => onSearchTermChange(event.target.value)}
          placeholder="Enter a search term"
        />
        <button className="hostels-button" type="submit">
          Search
        </button>
        <button
          className="hostels-button hostels-button--secondary"
          type="button"
          onClick={onClear}
          disabled={!searchTerm && !isSearchActive}
        >
          Clear
        </button>
      </div>
    </form>
  );
}
